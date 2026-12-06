const path = require("path");
const fs = require("fs");
require("dotenv").config({ path: path.join(__dirname, "../../.env") });
const { describe, test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { Pool } = require("pg");

const {
    DEFAULT_CONVERSATION_TITLE,
    ConversationConflictError,
    ConversationInvalidStateError,
    createConversation,
    listConversations,
    getConversationWithMessages,
    appendUserMessage,
    finalizeAssistantMessage,
    deleteConversation,
    updateConversationTitle
} = require("../../src/models/files/ai/aiConversation.model");

const { createUsageRequest } = require("../../src/models/files/ai/aiUsageRequest.model");

describe("Phase 1.11 — Unit 1: Conversation Schema & Persistence Model Integration Suite", () => {
    let adminPool;
    let testPool;
    let testDbName;
    let userAId;
    let userBId;

    const schemaPath = path.join(__dirname, "../../src/models/schema/ai_conversations.sql");
    const rollbackPath = path.join(__dirname, "../../src/models/schema/ai_conversations_rollback.sql");
    const unit1SchemaPath = path.join(__dirname, "../../src/models/schema/ai_admission_and_dispatch.sql");

    before(async () => {
        const defaultUrl = process.env.DATABASE_URL;
        if (!defaultUrl) {
            throw new Error("DATABASE_URL not defined in Backend/.env");
        }

        // Provision isolated disposable PostgreSQL test database
        adminPool = new Pool({ connectionString: defaultUrl, ssl: false });
        testDbName = `evolexa_u11_conv_test_${Date.now()}`;
        await adminPool.query(`CREATE DATABASE "${testDbName}";`);

        const testDbUrl = defaultUrl.replace(/\/[^/?]+(\?.*)?$/, `/${testDbName}$1`);
        testPool = new Pool({ connectionString: testDbUrl, ssl: false });

        // Create minimal users prerequisite and seed two distinct test users
        await testPool.query(`
            CREATE TABLE users (
                id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                email TEXT UNIQUE NOT NULL
            );
        `);

        const resA = await testPool.query(
            "INSERT INTO users (email) VALUES ('u11_user_a@example.com') RETURNING id;"
        );
        const resB = await testPool.query(
            "INSERT INTO users (email) VALUES ('u11_user_b@example.com') RETURNING id;"
        );
        userAId = resA.rows[0].id;
        userBId = resB.rows[0].id;

        // Apply Unit 1 AI admission DDL to confirm coexistence and non-interference
        const unit1Sql = fs.readFileSync(unit1SchemaPath, "utf8");
        await testPool.query(unit1Sql);
    });

    after(async () => {
        if (testPool) {
            await testPool.end();
        }
        if (adminPool && testDbName) {
            await adminPool.query(
                `SELECT pg_terminate_backend(pid)
                 FROM pg_stat_activity
                 WHERE datname = $1 AND pid <> pg_backend_pid();`,
                [testDbName]
            );
            await adminPool.query(`DROP DATABASE "${testDbName}";`);
            await adminPool.end();
        }
    });

    describe("1. Migration, Safe Rollback & Reapplication Lifecycle", () => {
        test("applies forward DDL, executes RESTRICT rollback leaving unrelated tables intact, and reapplies cleanly", async () => {
            const forwardSql = fs.readFileSync(schemaPath, "utf8");
            const rollbackSql = fs.readFileSync(rollbackPath, "utf8");

            // 1. Forward migration
            await testPool.query(forwardSql);

            const createdCheck = await testPool.query(`
                SELECT table_name
                FROM information_schema.tables
                WHERE table_schema = 'public'
                  AND table_name IN ('ai_conversations', 'ai_conversation_messages')
                ORDER BY table_name;
            `);
            assert.deepEqual(
                createdCheck.rows.map((r) => r.table_name),
                ["ai_conversation_messages", "ai_conversations"]
            );

            // 2. Rollback using RESTRICT
            await testPool.query(rollbackSql);

            const droppedCheck = await testPool.query(`
                SELECT table_name
                FROM information_schema.tables
                WHERE table_schema = 'public'
                  AND table_name IN ('ai_conversations', 'ai_conversation_messages');
            `);
            assert.equal(droppedCheck.rows.length, 0);

            // Confirm users and Unit 1 admission tables remain untouched
            const unrelatedCheck = await testPool.query(`
                SELECT table_name
                FROM information_schema.tables
                WHERE table_schema = 'public'
                  AND table_name IN ('users', 'ai_admission_instance_lease', 'ai_usage_requests', 'ai_dispatch_attempts')
                ORDER BY table_name;
            `);
            assert.equal(unrelatedCheck.rows.length, 4);

            // 3. Reapplication & idempotent second forward run
            await testPool.query(forwardSql);
            await testPool.query(forwardSql);

            const reappliedCheck = await testPool.query(`
                SELECT table_name
                FROM information_schema.tables
                WHERE table_schema = 'public'
                  AND table_name IN ('ai_conversations', 'ai_conversation_messages')
                ORDER BY table_name;
            `);
            assert.equal(reappliedCheck.rows.length, 2);
        });
    });

    describe("2. Conversation Creation, Defaults, Listing & Title Validation", () => {
        test("creates conversation with default title, nextTurnSequence = 1, and camelCase DTO", async () => {
            const conv = await createConversation({ userId: userAId }, testPool);

            assert.ok(conv.id);
            assert.equal(conv.userId, userAId);
            assert.equal(conv.title, DEFAULT_CONVERSATION_TITLE);
            assert.equal(conv.nextTurnSequence, 1);
            assert.ok(conv.createdAt instanceof Date);
            assert.ok(conv.updatedAt instanceof Date);
            assert.equal(conv.user_id, undefined);
        });

        test("rejects invalid, empty, and oversized titles in model and DB CHECK constraint", async () => {
            await assert.rejects(
                () => createConversation({ userId: userAId, title: "   " }, testPool),
                RangeError
            );
            await assert.rejects(
                () => createConversation({ userId: userAId, title: "a".repeat(121) }, testPool),
                RangeError
            );

            // Raw SQL verification of CHECK constraints
            await assert.rejects(
                () => testPool.query("INSERT INTO ai_conversations (user_id, title) VALUES ($1, '   ');", [userAId]),
                (err) => err.code === "23514"
            );
            await assert.rejects(
                () =>
                    testPool.query("INSERT INTO ai_conversations (user_id, title) VALUES ($1, $2);", [
                        userAId,
                        "x".repeat(121)
                    ]),
                (err) => err.code === "22001" || err.code === "23514"
            );
        });

        test("lists only owner conversations with deterministic updated_at DESC, id DESC ordering and pagination", async () => {
            // Isolate with a fresh userC
            const userCRes = await testPool.query(
                "INSERT INTO users (email) VALUES ('u11_user_c_list@example.com') RETURNING id;"
            );
            const userCId = userCRes.rows[0].id;

            const c1 = await createConversation({ userId: userCId, title: "First" }, testPool);
            const c2 = await createConversation({ userId: userCId, title: "Second" }, testPool);
            const c3 = await createConversation({ userId: userCId, title: "Third" }, testPool);
            await createConversation({ userId: userBId, title: "User B Other" }, testPool);

            // Force explicit updated_at ordering: c2 newest, c3 & c1 equal timestamps ordered by id DESC
            const tNew = "2026-12-01T12:00:10.000Z";
            const tTie = "2026-12-01T12:00:05.000Z";
            await testPool.query("UPDATE ai_conversations SET created_at = $2, updated_at = $2 WHERE id = $1;", [c2.id, tNew]);
            await testPool.query("UPDATE ai_conversations SET created_at = $2, updated_at = $2 WHERE id = ANY($1::uuid[]);", [
                [c1.id, c3.id],
                tTie
            ]);

            const expectedTieOrder = [c1.id, c3.id].sort((a, b) => (a < b ? 1 : -1));
            const expectedOrder = [c2.id, ...expectedTieOrder];

            const page1 = await listConversations(userCId, { limit: 2, offset: 0 }, testPool);
            assert.equal(page1.conversations.length, 2);
            assert.equal(page1.hasMore, true);
            assert.deepEqual(
                page1.conversations.map((c) => c.id),
                expectedOrder.slice(0, 2)
            );

            const page2 = await listConversations(userCId, { limit: 2, offset: 2 }, testPool);
            assert.equal(page2.conversations.length, 1);
            assert.equal(page2.hasMore, false);
            assert.equal(page2.conversations[0].id, expectedOrder[2]);
            assert.ok(page2.conversations.every((c) => c.userId === userCId));
        });

        test("updates title only when owned by requesting user", async () => {
            const conv = await createConversation({ userId: userAId, title: "Original" }, testPool);

            const foreignAttempt = await updateConversationTitle(userBId, conv.id, "Hijacked", testPool);
            assert.equal(foreignAttempt, null);

            const ownerUpdate = await updateConversationTitle(userAId, conv.id, "Updated Strategy Title", testPool);
            assert.ok(ownerUpdate);
            assert.equal(ownerUpdate.title, "Updated Strategy Title");

            const fetched = await getConversationWithMessages(userAId, conv.id, {}, testPool);
            assert.equal(fetched.conversation.title, "Updated Strategy Title");
        });
    });

    describe("3. Cross-User Isolation & Composite Referential Integrity", () => {
        test("rejects cross-user retrieval and deletion without leaking state", async () => {
            const convA = await createConversation({ userId: userAId, title: "Confidential A" }, testPool);
            await appendUserMessage(
                {
                    userId: userAId,
                    conversationId: convA.id,
                    correlationId: `corr-iso-${Date.now()}`,
                    content: "Private strategy question"
                },
                testPool
            );

            const foreignGet = await getConversationWithMessages(userBId, convA.id, {}, testPool);
            assert.equal(foreignGet, null);

            const foreignDel = await deleteConversation(userBId, convA.id, testPool);
            assert.deepEqual(foreignDel, { deleted: false, conversationId: convA.id });

            const ownerGet = await getConversationWithMessages(userAId, convA.id, {}, testPool);
            assert.equal(ownerGet.messages.length, 1);
        });

        test("database composite foreign key blocks inserting message with mismatched user_id", async () => {
            const convA = await createConversation({ userId: userAId, title: "Owner A" }, testPool);

            await assert.rejects(
                () =>
                    testPool.query(
                        `INSERT INTO ai_conversation_messages (
                            conversation_id, user_id, turn_sequence, role, content, correlation_id, status
                        ) VALUES ($1::uuid, $2::uuid, 1, 'user', 'Spoofed message', 'corr-spoof-1', 'completed');`,
                        [convA.id, userBId]
                    ),
                (err) => err.code === "23503" && err.constraint === "fk_ai_conv_messages_conv_user"
            );
        });
    });

    describe("4. Schema Constraints: Roles, Statuses, Bounds & Non-Null Correlation", () => {
        test("enforces role, status, content bounds, and NOT NULL correlation_id at model and DB layers", async () => {
            const conv = await createConversation({ userId: userAId, title: "Constraints Test" }, testPool);

            // Role 'system' rejected by DB CHECK constraint
            await assert.rejects(
                () =>
                    testPool.query(
                        `INSERT INTO ai_conversation_messages (
                            conversation_id, user_id, turn_sequence, role, content, correlation_id, status
                        ) VALUES ($1::uuid, $2::uuid, 1, 'system', 'System override', 'corr-sys-1', 'completed');`,
                        [conv.id, userAId]
                    ),
                (err) => err.code === "23514" && err.constraint === "chk_ai_conv_messages_role_valid"
            );

            // Invalid assistant status rejected by model and DB CHECK constraint
            await assert.rejects(
                () =>
                    finalizeAssistantMessage(
                        {
                            userId: userAId,
                            conversationId: conv.id,
                            correlationId: "corr-bad-status",
                            content: "hello",
                            status: "streaming"
                        },
                        testPool
                    ),
                RangeError
            );
            await assert.rejects(
                () =>
                    testPool.query(
                        `INSERT INTO ai_conversation_messages (
                            conversation_id, user_id, turn_sequence, role, content, correlation_id, status
                        ) VALUES ($1::uuid, $2::uuid, 1, 'assistant', 'hello', 'corr-bad-st', 'streaming');`,
                        [conv.id, userAId]
                    ),
                (err) => err.code === "23514" && err.constraint === "chk_ai_conv_messages_status_valid"
            );

            // Empty user content rejected by model and DB CHECK constraint
            await assert.rejects(
                () =>
                    appendUserMessage(
                        { userId: userAId, conversationId: conv.id, correlationId: "corr-empty", content: "   " },
                        testPool
                    ),
                RangeError
            );
            await assert.rejects(
                () =>
                    testPool.query(
                        `INSERT INTO ai_conversation_messages (
                            conversation_id, user_id, turn_sequence, role, content, correlation_id, status
                        ) VALUES ($1::uuid, $2::uuid, 1, 'user', '   ', 'corr-empty-db', 'completed');`,
                        [conv.id, userAId]
                    ),
                (err) => err.code === "23514" && err.constraint === "chk_ai_conv_messages_content_bounds"
            );

            // Oversized content (> 32,768 chars) rejected by model and DB CHECK constraint
            const oversized = "z".repeat(32769);
            await assert.rejects(
                () =>
                    appendUserMessage(
                        { userId: userAId, conversationId: conv.id, correlationId: "corr-over", content: oversized },
                        testPool
                    ),
                RangeError
            );
            await assert.rejects(
                () =>
                    testPool.query(
                        `INSERT INTO ai_conversation_messages (
                            conversation_id, user_id, turn_sequence, role, content, correlation_id, status
                        ) VALUES ($1::uuid, $2::uuid, 1, 'user', $3, 'corr-over-db', 'completed');`,
                        [conv.id, userAId, oversized]
                    ),
                (err) => err.code === "23514" && err.constraint === "chk_ai_conv_messages_content_bounds"
            );

            // Required correlationId enforced before SQL and at DB NOT NULL constraint
            await assert.rejects(
                () =>
                    appendUserMessage(
                        { userId: userAId, conversationId: conv.id, correlationId: null, content: "Valid text" },
                        testPool
                    ),
                TypeError
            );
            await assert.rejects(
                () =>
                    appendUserMessage(
                        { userId: userAId, conversationId: conv.id, correlationId: "   ", content: "Valid text" },
                        testPool
                    ),
                RangeError
            );
            await assert.rejects(
                () =>
                    finalizeAssistantMessage(
                        { userId: userAId, conversationId: conv.id, correlationId: "", content: "Valid reply", status: "completed" },
                        testPool
                    ),
                RangeError
            );
            await assert.rejects(
                () =>
                    testPool.query(
                        `INSERT INTO ai_conversation_messages (
                            conversation_id, user_id, turn_sequence, role, content, correlation_id, status
                        ) VALUES ($1::uuid, $2::uuid, 1, 'user', 'Direct NULL corr', NULL, 'completed');`,
                        [conv.id, userAId]
                    ),
                (err) => err.code === "23502"
            );
        });
    });

    describe("5. Ordering, Concurrency, Idempotency & User/Assistant Pairing", () => {
        test("orders sequential messages deterministically even with identical created_at timestamps", async () => {
            const conv = await createConversation({ userId: userAId, title: "Ordering Test" }, testPool);

            const m1 = await appendUserMessage(
                { userId: userAId, conversationId: conv.id, correlationId: "ord-1", content: "Turn 1" },
                testPool
            );
            const m2 = await finalizeAssistantMessage(
                { userId: userAId, conversationId: conv.id, correlationId: "ord-1", content: "Reply 1", status: "completed" },
                testPool
            );
            const m3 = await appendUserMessage(
                { userId: userAId, conversationId: conv.id, correlationId: "ord-2", content: "Turn 2" },
                testPool
            );

            // Pin identical timestamps to verify ordering depends strictly on turn_sequence
            await testPool.query(
                "UPDATE ai_conversation_messages SET created_at = '2026-12-01T13:00:00.000Z' WHERE conversation_id = $1;",
                [conv.id]
            );

            assert.equal(m1.message.turnSequence, 1);
            assert.equal(m2.message.turnSequence, 2);
            assert.equal(m3.message.turnSequence, 3);

            const loaded = await getConversationWithMessages(userAId, conv.id, {}, testPool);
            assert.deepEqual(
                loaded.messages.map((m) => m.turnSequence),
                [1, 2, 3]
            );
            assert.deepEqual(
                loaded.messages.map((m) => m.content),
                ["Turn 1", "Reply 1", "Turn 2"]
            );
        });

        test("allocates unique contiguous turn_sequence values under 10 concurrent inserts", async () => {
            const conv = await createConversation({ userId: userAId, title: "Concurrency Race" }, testPool);

            const writes = Array.from({ length: 10 }, (_, idx) =>
                appendUserMessage(
                    {
                        userId: userAId,
                        conversationId: conv.id,
                        correlationId: `conc-corr-${idx}`,
                        content: `Concurrent message ${idx}`
                    },
                    testPool
                )
            );

            const results = await Promise.all(writes);
            assert.ok(results.every((r) => r.status === "CREATED"));

            const seqs = results.map((r) => r.message.turnSequence).sort((a, b) => a - b);
            assert.deepEqual(seqs, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);

            const loaded = await getConversationWithMessages(userAId, conv.id, {}, testPool);
            assert.equal(loaded.conversation.nextTurnSequence, 11);
            assert.deepEqual(
                loaded.messages.map((m) => m.turnSequence),
                [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]
            );
        });

        test("enforces idempotent replay, divergent conflict, and user/assistant correlation pairing", async () => {
            const conv = await createConversation({ userId: userAId, title: "Idempotency & Pairing" }, testPool);
            const corrId = "corr-pair-1";

            // 1. Assistant finalization without a matching user turn fails fail-closed
            await assert.rejects(
                () =>
                    finalizeAssistantMessage(
                        {
                            userId: userAId,
                            conversationId: conv.id,
                            correlationId: corrId,
                            content: "Orphan reply",
                            status: "completed"
                        },
                        testPool
                    ),
                (err) => err instanceof ConversationInvalidStateError && err.code === "AI_CHAT_MISSING_USER_TURN"
            );

            // Confirm sequence was NOT incremented by rejected orphan attempt
            const afterReject = await getConversationWithMessages(userAId, conv.id, {}, testPool);
            assert.equal(afterReject.conversation.nextTurnSequence, 1);
            assert.equal(afterReject.messages.length, 0);

            // 2. Append user turn -> sequence 1
            const u1 = await appendUserMessage(
                { userId: userAId, conversationId: conv.id, correlationId: corrId, content: "How should I prep?" },
                testPool
            );
            assert.equal(u1.status, "CREATED");
            assert.equal(u1.message.turnSequence, 1);

            // 3. Exact user replay -> IDEMPOTENT_REPLAY, sequence stays 2
            const uReplay = await appendUserMessage(
                { userId: userAId, conversationId: conv.id, correlationId: corrId, content: "How should I prep?" },
                testPool
            );
            assert.equal(uReplay.status, "IDEMPOTENT_REPLAY");
            assert.equal(uReplay.message.id, u1.message.id);
            assert.equal(uReplay.conversation.nextTurnSequence, 2);

            // 4. Divergent user replay -> ConversationConflictError
            await assert.rejects(
                () =>
                    appendUserMessage(
                        { userId: userAId, conversationId: conv.id, correlationId: corrId, content: "Altered question" },
                        testPool
                    ),
                (err) => err instanceof ConversationConflictError && err.code === "AI_CHAT_CORRELATION_CONFLICT"
            );

            // 5. Finalize assistant turn sharing the same correlationId -> sequence 2
            const a1 = await finalizeAssistantMessage(
                {
                    userId: userAId,
                    conversationId: conv.id,
                    correlationId: corrId,
                    content: "Focus on system design and behavioral examples.",
                    status: "completed"
                },
                testPool
            );
            assert.equal(a1.status, "CREATED");
            assert.equal(a1.message.turnSequence, 2);
            assert.equal(a1.message.correlationId, corrId);
            assert.equal(a1.conversation.nextTurnSequence, 3);

            // 6. Exact assistant replay -> IDEMPOTENT_REPLAY, sequence stays 3
            const aReplay = await finalizeAssistantMessage(
                {
                    userId: userAId,
                    conversationId: conv.id,
                    correlationId: corrId,
                    content: "Focus on system design and behavioral examples.",
                    status: "completed"
                },
                testPool
            );
            assert.equal(aReplay.status, "IDEMPOTENT_REPLAY");
            assert.equal(aReplay.message.id, a1.message.id);
            assert.equal(aReplay.conversation.nextTurnSequence, 3);

            // 7. Divergent assistant content or status -> ConversationConflictError
            await assert.rejects(
                () =>
                    finalizeAssistantMessage(
                        {
                            userId: userAId,
                            conversationId: conv.id,
                            correlationId: corrId,
                            content: "Different reply",
                            status: "completed"
                        },
                        testPool
                    ),
                (err) => err instanceof ConversationConflictError && err.code === "AI_CHAT_CORRELATION_CONFLICT"
            );
            await assert.rejects(
                () =>
                    finalizeAssistantMessage(
                        {
                            userId: userAId,
                            conversationId: conv.id,
                            correlationId: corrId,
                            content: "Focus on system design and behavioral examples.",
                            status: "aborted"
                        },
                        testPool
                    ),
                (err) => err instanceof ConversationConflictError && err.code === "AI_CHAT_CORRELATION_CONFLICT"
            );

            // 8. Aborted assistant message with empty content succeeds when user turn exists
            const abortedCorr = "corr-aborted-empty";
            await appendUserMessage(
                { userId: userAId, conversationId: conv.id, correlationId: abortedCorr, content: "Cancel me" },
                testPool
            );
            const abortedReply = await finalizeAssistantMessage(
                { userId: userAId, conversationId: conv.id, correlationId: abortedCorr, content: "", status: "aborted" },
                testPool
            );
            assert.equal(abortedReply.status, "CREATED");
            assert.equal(abortedReply.message.status, "aborted");
            assert.equal(abortedReply.message.content, "");
        });

        test("rolls back sequence and message atomically on transaction failure without gaps", async () => {
            const conv = await createConversation({ userId: userAId, title: "Rollback Atomicity" }, testPool);

            const client = await testPool.connect();
            try {
                await client.query("BEGIN;");
                const res = await appendUserMessage(
                    { userId: userAId, conversationId: conv.id, correlationId: "corr-rb-1", content: "Will rollback" },
                    client
                );
                assert.equal(res.message.turnSequence, 1);
                await client.query("ROLLBACK;");
            } finally {
                client.release();
            }

            const afterRb = await getConversationWithMessages(userAId, conv.id, {}, testPool);
            assert.equal(afterRb.conversation.nextTurnSequence, 1);
            assert.equal(afterRb.messages.length, 0);

            // Next real write still gets turnSequence = 1 (zero gap)
            const cleanWrite = await appendUserMessage(
                { userId: userAId, conversationId: conv.id, correlationId: "corr-rb-clean", content: "Clean first turn" },
                testPool
            );
            assert.equal(cleanWrite.message.turnSequence, 1);
        });
    });

    describe("6. Hard Deletion, Cascade, Bounded History & Concurrent Delete/Finalize Race", () => {
        test("hard deletes conversation, cascades messages, and leaves ai_usage_requests untouched", async () => {
            const sharedCorr = `corr-cascade-${Date.now()}`;
            await createUsageRequest(
                { userId: userAId, correlationId: sharedCorr, requestedTokensReserved: 10 },
                testPool
            );

            const conv = await createConversation({ userId: userAId, title: "To Delete" }, testPool);
            await appendUserMessage(
                { userId: userAId, conversationId: conv.id, correlationId: sharedCorr, content: "Prompt" },
                testPool
            );
            await finalizeAssistantMessage(
                { userId: userAId, conversationId: conv.id, correlationId: sharedCorr, content: "Answer", status: "completed" },
                testPool
            );

            const delRes = await deleteConversation(userAId, conv.id, testPool);
            assert.deepEqual(delRes, { deleted: true, conversationId: conv.id });

            const orphanMsgs = await testPool.query(
                "SELECT id FROM ai_conversation_messages WHERE conversation_id = $1;",
                [conv.id]
            );
            assert.equal(orphanMsgs.rows.length, 0);

            const usageRow = await testPool.query(
                "SELECT correlation_id FROM ai_usage_requests WHERE correlation_id = $1;",
                [sharedCorr]
            );
            assert.equal(usageRow.rows.length, 1);
        });

        test("retrieves bounded message history window and keyset older pages in ascending order", async () => {
            const conv = await createConversation({ userId: userAId, title: "Bounded History" }, testPool);

            // Seed 80 ordered turns (40 user + 40 assistant)
            for (let i = 1; i <= 40; i++) {
                const corr = `hist-corr-${i}`;
                await appendUserMessage(
                    { userId: userAId, conversationId: conv.id, correlationId: corr, content: `User Q${i}` },
                    testPool
                );
                await finalizeAssistantMessage(
                    { userId: userAId, conversationId: conv.id, correlationId: corr, content: `Assistant A${i}`, status: "completed" },
                    testPool
                );
            }

            // Default limit = 50 -> turns 31..80 ascending
            const latestPage = await getConversationWithMessages(userAId, conv.id, {}, testPool);
            assert.equal(latestPage.messages.length, 50);
            assert.equal(latestPage.hasMoreOlder, true);
            assert.equal(latestPage.messages[0].turnSequence, 31);
            assert.equal(latestPage.messages[49].turnSequence, 80);

            // Fetch remaining older 30 turns before turnSequence 31 -> turns 1..30 ascending
            const olderPage = await getConversationWithMessages(
                userAId,
                conv.id,
                { limit: 50, beforeTurnSequence: 31 },
                testPool
            );
            assert.equal(olderPage.messages.length, 30);
            assert.equal(olderPage.hasMoreOlder, false);
            assert.equal(olderPage.messages[0].turnSequence, 1);
            assert.equal(olderPage.messages[29].turnSequence, 30);
        });

        test("handles concurrent delete and finalizeAssistantMessage safely without orphan errors", async () => {
            const conv = await createConversation({ userId: userAId, title: "Delete Race" }, testPool);
            const corr = `corr-del-race-${Date.now()}`;

            await appendUserMessage(
                { userId: userAId, conversationId: conv.id, correlationId: corr, content: "Pending stream" },
                testPool
            );

            // Race deletion and assistant finalization concurrently
            const [delResult, finalizeResult] = await Promise.all([
                deleteConversation(userAId, conv.id, testPool),
                finalizeAssistantMessage(
                    {
                        userId: userAId,
                        conversationId: conv.id,
                        correlationId: corr,
                        content: "Finalized response",
                        status: "completed"
                    },
                    testPool
                )
            ]);

            assert.equal(delResult.deleted, true);
            assert.ok(["CREATED", "NOT_FOUND"].includes(finalizeResult.status));

            // Regardless of winner order, conversation and messages must now be completely absent
            const afterAll = await getConversationWithMessages(userAId, conv.id, {}, testPool);
            assert.equal(afterAll, null);
        });
    });
});
