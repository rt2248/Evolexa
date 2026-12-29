const CURRENCY_SYMBOLS = {
    INR: "₹",
    USD: "$",
    EUR: "€",
    GBP: "£",
};

const formatCompactAmount = (amount, currency) => {
    if (currency === "INR") {
        if (amount >= 10000000) {
            const crores = amount / 10000000;
            return `${Number.isInteger(crores) ? crores : crores.toFixed(2).replace(/\.?0+$/, "")}Cr`;
        }
        if (amount >= 100000) {
            const lakhs = amount / 100000;
            return `${Number.isInteger(lakhs) ? lakhs : lakhs.toFixed(1)}L`;
        }
        if (amount >= 1000) {
            const thousands = amount / 1000;
            return `${Number.isInteger(thousands) ? thousands : thousands.toFixed(1)}K`;
        }
        return String(Math.round(amount));
    }

    // Standard international compact notation (USD, EUR, GBP, AED, CAD, SGD, etc.)
    if (amount >= 1000000) {
        const millions = amount / 1000000;
        return `${Number.isInteger(millions) ? millions : millions.toFixed(2).replace(/\.?0+$/, "")}M`;
    }
    if (amount >= 1000) {
        const thousands = amount / 1000;
        return `${Number.isInteger(thousands) ? thousands : thousands.toFixed(1)}K`;
    }
    return String(Math.round(amount));
};

export function formatCompensation(job) {
    if (!job) return null;
    const { compensationMin, compensationMax, compensationPeriod, compensationCurrency } = job;

    const min = compensationMin !== null && compensationMin !== undefined && compensationMin !== ""
        ? Number(compensationMin)
        : null;
    const max = compensationMax !== null && compensationMax !== undefined && compensationMax !== ""
        ? Number(compensationMax)
        : null;

    const hasMin = min !== null && Number.isFinite(min) && min > 0;
    const hasMax = max !== null && Number.isFinite(max) && max > 0;
    if (!hasMin && !hasMax) return null;

    const normalizedCurrency =
        typeof compensationCurrency === "string" && compensationCurrency.trim()
            ? compensationCurrency.trim().toUpperCase()
            : null;
    const prefix = normalizedCurrency
        ? CURRENCY_SYMBOLS[normalizedCurrency] || `${normalizedCurrency} `
        : "";

    const periodLabel =
        compensationPeriod === "monthly"
            ? "/mo"
            : compensationPeriod === "yearly"
            ? "/yr"
            : "";

    if (hasMin && hasMax && min !== max) {
        const formattedMin = formatCompactAmount(min, normalizedCurrency);
        const formattedMax = formatCompactAmount(max, normalizedCurrency);
        const range = normalizedCurrency && CURRENCY_SYMBOLS[normalizedCurrency]
            ? `${prefix}${formattedMin} - ${prefix}${formattedMax}`
            : `${prefix}${formattedMin} - ${formattedMax}`;
        return `${range}${periodLabel}`;
    }

    const single = hasMin ? min : max;
    return `${prefix}${formatCompactAmount(single, normalizedCurrency)}${periodLabel}`;
}
