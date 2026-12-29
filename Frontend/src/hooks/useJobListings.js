import { useState, useEffect, useRef } from "react";
import { getListingsPage } from "../services/jobSearchService";

const DEBOUNCE_DELAY = 400;
const PAGE_SIZE = 25;

const initialFilters = {
    search: "",
    type: "",
    workMode: "",
    experienceLevel: "",
    location: "",
    salaryMin: "",
    salaryMax: "",
    postedWithin: "",
    tags: [],
};

const initialPagination = {
    page: 1,
    limit: PAGE_SIZE,
    total: 0,
    totalPages: 1,
    hasMore: false,
};

export function useJobListings() {
    const [filters, setFilters] = useState(initialFilters);
    const [debouncedSearch, setDebouncedSearch] = useState(filters.search);
    const [page, setPage] = useState(1);
    const [listings, setListings] = useState([]);
    const [pagination, setPagination] = useState(initialPagination);
    const [isLoading, setIsLoading] = useState(true);
    const [error, setError] = useState(null);

    const debounceTimer = useRef(null);

    const updateFilter = (key, value) => {
        setFilters((prev) => ({ ...prev, [key]: value }));
        setPage(1);
    };

    const clearFilters = () => {
        setFilters(initialFilters);
        setPage(1);
    };

    // Debounce only the search text — every other filter updates immediately.
    useEffect(() => {
        if (debounceTimer.current) clearTimeout(debounceTimer.current);

        debounceTimer.current = setTimeout(() => {
            setDebouncedSearch((prev) => {
                if (prev !== filters.search) {
                    setPage(1);
                    return filters.search;
                }
                return prev;
            });
        }, DEBOUNCE_DELAY);

        return () => clearTimeout(debounceTimer.current);
    }, [filters.search]);

    // Actual fetch — depends on debouncedSearch, filters, and current page.
    useEffect(() => {
        const fetchListings = async () => {
            setIsLoading(true);
            setError(null);

            try {
                const activeFilters = {
                    ...filters,
                    search: debouncedSearch,
                    page,
                    limit: PAGE_SIZE,
                };
                const data = await getListingsPage(activeFilters);
                setListings(data.listings);
                setPagination(data.pagination);
            } catch (err) {
                console.error("Error fetching listings: ", err);
                setError(err.message || "Something went wrong while fetching listings");
            } finally {
                setIsLoading(false);
            }
        };

        fetchListings();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [
        debouncedSearch,
        filters.type,
        filters.workMode,
        filters.experienceLevel,
        filters.location,
        filters.salaryMin,
        filters.salaryMax,
        filters.postedWithin,
        filters.tags,
        page,
    ]);

    return {
        filters,
        updateFilter,
        clearFilters,
        listings,
        pagination,
        page,
        setPage,
        isLoading,
        error,
    };
}