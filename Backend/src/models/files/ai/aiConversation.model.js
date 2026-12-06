const defaultPool = require("../../../configs/db");
const { withTransaction } = require("./index");
const { validateString, validateUuid, validateIntegerBounds } = require("./aiAdmissionLease.model");
const { AiError } = require("../../../services/ai/contracts/errors/AiError");

const DEFAULT_CONVERSATION_TITLE = "New Career Strategy Chat";
const MAX_TITLE_LENGTH = 120;
const MAX_CONTENT_LENGTH = 32768;
const MAX_CORRELATION_ID_LENGTH = 128;

const VALID_ASSISTANT_STATUSES = Object.freeze(new Set(["completed", "aborted", "failed"]));

/**
 * Thrown when a correlation replay conflicts with persisted message content or status (HTTP 409).
 */
class ConversationConflictError extends AiError {
    constructor(message, options = {}) {
        super(message, {
            code: "AI_CHAT_CORRELATION_CONFLICT",
            statusCode: 409,
            publicMessage: "Conflicting conversation message already exists for this correlation ID.",
            ...options
        });
    }
}

/**
 * Thrown when finalizing an assistant turn without a matching persisted user turn (HTTP 409).
 */
class ConversationInvalidStateError extends AiError {
    constructor(message, options = {}) {
        super(message, {
            code: "AI_CHAT_MISSING_USER_TURN",
            statusCode: 409,
            publicMessage: "Cannot finalize assistant response without a matching user turn.",
            ...options
        });
    }
}

/**
 * Normalizes a raw ai_conversations row into a camelCase ConversationDTO.
 *
 * @param {object|null} row
 * @returns {object|null}
 */
const formatConversationRow = (row) => {
    if (!row) return null;
    return {
        id: row.id,
        userId: row.user_id,
        title: row.title,
        nextTurnSequence: Number(row.next_turn_sequence),
        createdAt: row.created_at,
        updatedAt: row.updated_at
    };
};

/**
 * Normalizes a raw ai_conversation_messages row into a camelCase MessageDTO.
 *
 * @param {object|null} row
 * @returns {object|null}
 */
const formatMessageRow = (row) => {
    if (!row) return null;
    return {
        id: row.id,
        conversationId: row.conversation_id,
        userId: row.user_id,
        turnSequence: Number(row.turn_sequence),
        role: row.role,
        content: row.content,
        correlationId: row.correlation_id,
        status: row.status,
        createdAt: row.created_at
    };
};

/**
 * Distinguishes a PoolClient (already inside or managing a single connection) from a Pool.
 * @private
 */
const isTransactionClient = (clientOrPool) =>
    Boolean(
        clientOrPool &&
            typeof clientOrPool.query === "function" &&
            (typeof clientOrPool.release === "function" || typeof clientOrPool.connect !== "function")
    );

/**
 * Executes work within an ACID transaction when given a Pool, or directly on an active PoolClient.
 * @private
 */
const runInTransaction = async (clientOrPool, callback) => {
    if (isTransactionClient(clientOrPool)) {
        return callback(clientOrPool);
    }
    return withTransaction(callback, clientOrPool || defaultPool);
};

/**
 * Validates assistant message content according to lifecycle status:
 * - 'completed' requires non-empty/non-whitespace text <= 32,768 chars.
 * - 'aborted' / 'failed' permit empty or partial text <= 32,768 chars.
 * @private
 */
const validateAssistantContent = (content, status) => {
    if (status === "completed") {
        return validateString(content, "content", MAX_CONTENT_LENGTH, true);
    }
    if (typeof content !== "string") {
        throw new TypeError("content must be a string.");
    }
    if (content.length > MAX_CONTENT_LENGTH) {
        throw new RangeError(
            `content length (${content.length}) exceeds maximum allowed length of ${MAX_CONTENT_LENGTH} characters.`
        );
    }
    return content;
};

/**
 * Creates a new user-owned conversation record.
 *
 * @param {{ userId: string, title?: string }} params
 * @param {import('pg').Pool|import('pg').PoolClient} [clientOrPool=defaultPool]
 * @returns {Promise<object>} ConversationDTO
 */
const createConversation = async ({ userId, title } = {}, clientOrPool = defaultPool) => {
    const validUserId = validateUuid(userId, "userId", true);
    const validTitle =
        title === undefined || title === null
            ? DEFAULT_CONVERSATION_TITLE
            : validateString(title, "title", MAX_TITLE_LENGTH, true);

    const query = `
        INSERT INTO ai_conversations (user_id, title)
        VALUES ($1::uuid, $2)
        RETURNING *;
    `;
    const res = await clientOrPool.query(query, [validUserId, validTitle]);
    return formatConversationRow(res.rows[0]);
};

/**
 * Lists conversations owned by the authenticated user with bounded pagination.
 *
 * @param {string} userId
 * @param {{ limit?: number, offset?: number }} [pagination]
 * @param {import('pg').Pool|import('pg').PoolClient} [clientOrPool=defaultPool]
 * @returns {Promise<{ conversations: object[], limit: number, offset: number, hasMore: boolean }>}
 */
const listConversations = async (
    userId,
    { limit = 20, offset = 0 } = {},
    clientOrPool = defaultPool
) => {
    const validUserId = validateUuid(userId, "userId", true);
    const validLimit = validateIntegerBounds(limit, "limit", 1, 100, true);
    const validOffset = validateIntegerBounds(offset, "offset", 0, 100000, true);

    const query = `
        SELECT *
        FROM ai_conversations
        WHERE user_id = $1::uuid
        ORDER BY updated_at DESC, id DESC
        LIMIT $2 OFFSET $3;
    `;
    const res = await clientOrPool.query(query, [validUserId, validLimit + 1, validOffset]);

    const hasMore = res.rows.length > validLimit;
    const rows = hasMore ? res.rows.slice(0, validLimit) : res.rows;

    return {
        conversations: rows.map(formatConversationRow),
        limit: validLimit,
        offset: validOffset,
        hasMore
    };
};

/**
 * Retrieves an owner-scoped conversation and a bounded chronological slice of its messages.
 * Always enforces explicit bounded history limits.
 *
 * @param {string} userId
 * @param {string} conversationId
 * @param {{ limit?: number, beforeTurnSequence?: number|null }} [options]
 * @param {import('pg').Pool|import('pg').PoolClient} [clientOrPool=defaultPool]
 * @returns {Promise<{ conversation: object, messages: object[], hasMoreOlder: boolean }|null>}
 */
const getConversationWithMessages = async (
    userId,
    conversationId,
    { limit = 50, beforeTurnSequence = null } = {},
    clientOrPool = defaultPool
) => {
    const validUserId = validateUuid(userId, "userId", true);
    const validConversationId = validateUuid(conversationId, "conversationId", true);
    const validLimit = validateIntegerBounds(limit, "limit", 1, 200, true);
    const validBeforeSeq =
        beforeTurnSequence === undefined || beforeTurnSequence === null
            ? null
            : validateIntegerBounds(beforeTurnSequence, "beforeTurnSequence", 1, Number.MAX_SAFE_INTEGER, true);

    return runInTransaction(clientOrPool, async (client) => {
        const convRes = await client.query(
            `SELECT * FROM ai_conversations WHERE id = $1::uuid AND user_id = $2::uuid;`,
            [validConversationId, validUserId]
        );
        if (convRes.rows.length === 0) {
            return null;
        }

        const msgQuery = validBeforeSeq !== null
            ? `
                SELECT *
                FROM ai_conversation_messages
                WHERE conversation_id = $1::uuid
                  AND user_id = $2::uuid
                  AND turn_sequence < $3
                ORDER BY turn_sequence DESC
                LIMIT $4;
            `
            : `
                SELECT *
                FROM ai_conversation_messages
                WHERE conversation_id = $1::uuid
                  AND user_id = $2::uuid
                ORDER BY turn_sequence DESC
                LIMIT $3;
            `;

        const msgParams =
            validBeforeSeq !== null
                ? [validConversationId, validUserId, validBeforeSeq, validLimit + 1]
                : [validConversationId, validUserId, validLimit + 1];

        const msgRes = await client.query(msgQuery, msgParams);
        const hasMoreOlder = msgRes.rows.length > validLimit;
        const pageRows = hasMoreOlder ? msgRes.rows.slice(0, validLimit) : msgRes.rows;

        // Reverse descending DB slice into ascending chronological turn_sequence order
        const orderedMessages = pageRows.reverse().map(formatMessageRow);

        return {
            conversation: formatConversationRow(convRes.rows[0]),
            messages: orderedMessages,
            hasMoreOlder
        };
    });
};

/**
 * Shared transactional message writer with per-conversation FOR UPDATE lock,
 * correlation replay checking, optional paired-user-turn verification, and
 * SAVEPOINT-protected unique-constraint race handling.
 *
 * Concurrency Note:
 * Acquiring SELECT ... FOR UPDATE on ai_conversations guarantees unique, monotonically
 * allocated turn_sequence numbers for all writes within that conversation. It does NOT
 * independently guarantee logical completion order across overlapping concurrent AI turns;
 * active-turn serialization belongs to later application orchestration (Unit 3).
 *
 * @private
 */
const writeMessageWithLock = async (
    { userId, conversationId, correlationId, content, role, status, requirePairedUserTurn = false },
    clientOrPool
) => {
    return runInTransaction(clientOrPool, async (client) => {
        // 1. Acquire parent row exclusive lock scoped by id and user_id
        const lockRes = await client.query(
            `SELECT * FROM ai_conversations WHERE id = $1::uuid AND user_id = $2::uuid FOR UPDATE;`,
            [conversationId, userId]
        );
        if (lockRes.rows.length === 0) {
            return { status: "NOT_FOUND", conversation: null, message: null };
        }
        const convRow = lockRes.rows[0];

        // 2. Check for existing correlation match before allocating turn_sequence
        const existingRes = await client.query(
            `SELECT * FROM ai_conversation_messages
             WHERE conversation_id = $1::uuid AND correlation_id = $2 AND role = $3
             LIMIT 1;`,
            [conversationId, correlationId, role]
        );
        if (existingRes.rows.length > 0) {
            const existing = existingRes.rows[0];
            const isExactReplay =
                existing.content === content &&
                (role === "user" || existing.status === status);

            if (isExactReplay) {
                return {
                    status: "IDEMPOTENT_REPLAY",
                    conversation: formatConversationRow(convRow),
                    message: formatMessageRow(existing)
                };
            }

            throw new ConversationConflictError(
                `Divergent ${role} message already exists for correlationId '${correlationId}' in conversation '${conversationId}'.`
            );
        }

        // 3. For assistant finalization, guarantee a matching persisted user turn exists
        if (requirePairedUserTurn) {
            const pairedUserRes = await client.query(
                `SELECT id FROM ai_conversation_messages
                 WHERE conversation_id = $1::uuid
                   AND user_id = $2::uuid
                   AND correlation_id = $3
                   AND role = 'user'
                 LIMIT 1;`,
                [conversationId, userId, correlationId]
            );
            if (pairedUserRes.rows.length === 0) {
                throw new ConversationInvalidStateError(
                    `Cannot finalize assistant message: no persisted user message found for correlationId '${correlationId}' in conversation '${conversationId}'.`
                );
            }
        }

        // 4. Allocate turn_sequence, update parent counter/timestamp, and insert inside SAVEPOINT
        const allocatedSeq = Number(convRow.next_turn_sequence);
        await client.query("SAVEPOINT sp_conv_msg_write;");

        try {
            const updatedConvRes = await client.query(
                `UPDATE ai_conversations
                 SET next_turn_sequence = next_turn_sequence + 1,
                     updated_at = CURRENT_TIMESTAMP
                 WHERE id = $1::uuid AND user_id = $2::uuid
                 RETURNING *;`,
                [conversationId, userId]
            );

            const insertedMsgRes = await client.query(
                `INSERT INTO ai_conversation_messages (
                    conversation_id, user_id, turn_sequence, role, content, correlation_id, status
                ) VALUES (
                    $1::uuid, $2::uuid, $3, $4, $5, $6, $7
                )
                RETURNING *;`,
                [conversationId, userId, allocatedSeq, role, content, correlationId, status]
            );

            await client.query("RELEASE SAVEPOINT sp_conv_msg_write;");

            return {
                status: "CREATED",
                conversation: formatConversationRow(updatedConvRes.rows[0]),
                message: formatMessageRow(insertedMsgRes.rows[0])
            };
        } catch (err) {
            await client.query("ROLLBACK TO SAVEPOINT sp_conv_msg_write;").catch(() => {});
            await client.query("RELEASE SAVEPOINT sp_conv_msg_write;").catch(() => {});

            // Handle PostgreSQL unique violation race on (conversation_id, correlation_id, role)
            if (err && err.code === "23505" && err.constraint === "uq_ai_conv_messages_corr_role") {
                const raceRes = await client.query(
                    `SELECT * FROM ai_conversation_messages
                     WHERE conversation_id = $1::uuid AND correlation_id = $2 AND role = $3
                     LIMIT 1;`,
                    [conversationId, correlationId, role]
                );
                if (raceRes.rows.length > 0) {
                    const raced = raceRes.rows[0];
                    if (raced.content === content && (role === "user" || raced.status === status)) {
                        return {
                            status: "IDEMPOTENT_REPLAY",
                            conversation: formatConversationRow(convRow),
                            message: formatMessageRow(raced)
                        };
                    }
                    throw new ConversationConflictError(
                        `Concurrent conflicting ${role} message detected for correlationId '${correlationId}'.`
                    );
                }
            }
            throw err;
        }
    });
};

/**
 * Appends a validated user message atomically under parent conversation row lock.
 * Requires a non-empty correlationId to enforce idempotency.
 *
 * @param {{ userId: string, conversationId: string, correlationId: string, content: string }} params
 * @param {import('pg').Pool|import('pg').PoolClient} [clientOrPool=defaultPool]
 * @returns {Promise<{ status: "CREATED"|"IDEMPOTENT_REPLAY"|"NOT_FOUND", conversation: object|null, message: object|null }>}
 */
const appendUserMessage = async (
    { userId, conversationId, correlationId, content } = {},
    clientOrPool = defaultPool
) => {
    const validUserId = validateUuid(userId, "userId", true);
    const validConversationId = validateUuid(conversationId, "conversationId", true);
    const validCorrelationId = validateString(correlationId, "correlationId", MAX_CORRELATION_ID_LENGTH, true);
    const validContent = validateString(content, "content", MAX_CONTENT_LENGTH, true);

    return writeMessageWithLock(
        {
            userId: validUserId,
            conversationId: validConversationId,
            correlationId: validCorrelationId,
            content: validContent,
            role: "user",
            status: "completed",
            requirePairedUserTurn: false
        },
        clientOrPool
    );
};

/**
 * Finalizes an assistant message paired with an existing user turn sharing the same correlationId.
 * Rejects orphan assistant messages with ConversationInvalidStateError.
 *
 * @param {{ userId: string, conversationId: string, correlationId: string, content: string, status?: "completed"|"aborted"|"failed" }} params
 * @param {import('pg').Pool|import('pg').PoolClient} [clientOrPool=defaultPool]
 * @returns {Promise<{ status: "CREATED"|"IDEMPOTENT_REPLAY"|"NOT_FOUND", conversation: object|null, message: object|null }>}
 */
const finalizeAssistantMessage = async (
    { userId, conversationId, correlationId, content, status = "completed" } = {},
    clientOrPool = defaultPool
) => {
    const validUserId = validateUuid(userId, "userId", true);
    const validConversationId = validateUuid(conversationId, "conversationId", true);
    const validCorrelationId = validateString(correlationId, "correlationId", MAX_CORRELATION_ID_LENGTH, true);

    if (typeof status !== "string" || !VALID_ASSISTANT_STATUSES.has(status)) {
        throw new RangeError(
            `status must be one of: ${Array.from(VALID_ASSISTANT_STATUSES).join(", ")}.`
        );
    }

    const validContent = validateAssistantContent(content, status);

    return writeMessageWithLock(
        {
            userId: validUserId,
            conversationId: validConversationId,
            correlationId: validCorrelationId,
            content: validContent,
            role: "assistant",
            status,
            requirePairedUserTurn: true
        },
        clientOrPool
    );
};

/**
 * Hard-deletes an owner-scoped conversation; cascades to ai_conversation_messages.
 *
 * @param {string} userId
 * @param {string} conversationId
 * @param {import('pg').Pool|import('pg').PoolClient} [clientOrPool=defaultPool]
 * @returns {Promise<{ deleted: boolean, conversationId: string }>}
 */
const deleteConversation = async (userId, conversationId, clientOrPool = defaultPool) => {
    const validUserId = validateUuid(userId, "userId", true);
    const validConversationId = validateUuid(conversationId, "conversationId", true);

    const res = await clientOrPool.query(
        `DELETE FROM ai_conversations WHERE id = $1::uuid AND user_id = $2::uuid RETURNING id;`,
        [validConversationId, validUserId]
    );

    return {
        deleted: res.rows.length > 0,
        conversationId: validConversationId
    };
};

/**
 * Updates the bounded title of an owner-scoped conversation.
 *
 * @param {string} userId
 * @param {string} conversationId
 * @param {string} title
 * @param {import('pg').Pool|import('pg').PoolClient} [clientOrPool=defaultPool]
 * @returns {Promise<object|null>} Updated ConversationDTO or null if not found/unauthorized
 */
const updateConversationTitle = async (userId, conversationId, title, clientOrPool = defaultPool) => {
    const validUserId = validateUuid(userId, "userId", true);
    const validConversationId = validateUuid(conversationId, "conversationId", true);
    const validTitle = validateString(title, "title", MAX_TITLE_LENGTH, true);

    const res = await clientOrPool.query(
        `UPDATE ai_conversations
         SET title = $3,
             updated_at = CURRENT_TIMESTAMP
         WHERE id = $1::uuid AND user_id = $2::uuid
         RETURNING *;`,
        [validConversationId, validUserId, validTitle]
    );

    return formatConversationRow(res.rows[0] || null);
};

module.exports = {
    DEFAULT_CONVERSATION_TITLE,
    MAX_TITLE_LENGTH,
    MAX_CONTENT_LENGTH,
    MAX_CORRELATION_ID_LENGTH,
    ConversationConflictError,
    ConversationInvalidStateError,
    formatConversationRow,
    formatMessageRow,
    createConversation,
    listConversations,
    getConversationWithMessages,
    appendUserMessage,
    finalizeAssistantMessage,
    deleteConversation,
    updateConversationTitle
};
