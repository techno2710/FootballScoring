// CSV-HILFSFUNKTIONEN
// RFC-4180-konformer Parser: unterstuetzt Felder in Anfuehrungszeichen (inkl. Kommas und
// escaped Quotes ""), CRLF-Zeilenenden und ein fuehrendes UTF-8-BOM.

function parseCSV(text) {
    const rows = [];
    let row = [];
    let field = "";
    let inQuotes = false;
    let source = text;

    if (source.charCodeAt(0) === 0xFEFF) {
        source = source.slice(1);
    }

    for (let i = 0; i < source.length; i++) {
        const ch = source[i];

        if (inQuotes) {
            if (ch === "\"") {
                if (source[i + 1] === "\"") {
                    field += "\"";
                    i++;
                } else {
                    inQuotes = false;
                }
            } else {
                field += ch;
            }
            continue;
        }

        if (ch === "\"") {
            inQuotes = true;
        } else if (ch === ",") {
            row.push(field);
            field = "";
        } else if (ch === "\n" || ch === "\r") {
            if (ch === "\r" && source[i + 1] === "\n") {
                i++;
            }
            row.push(field);
            rows.push(row);
            row = [];
            field = "";
        } else {
            field += ch;
        }
    }

    if (field !== "" || row.length > 0) {
        row.push(field);
        rows.push(row);
    }

    const nonEmpty = rows.filter(function (r) {
        return r.some(function (v) {
            return v.trim() !== "";
        });
    });

    if (nonEmpty.length === 0) {
        return [];
    }

    const headers = nonEmpty.shift().map(function (h) {
        return h.trim();
    });

    return nonEmpty.map(function (values) {
        const obj = {};
        headers.forEach(function (h, idx) {
            const value = values[idx];
            obj[h] = (value === undefined) ? "" : value.trim();
        });
        return obj;
    });
}

// Laedt eine Textdatei ohne Browser-Cache (wichtig fuer die OBS-Browserquelle / CEF).
async function fetchText(path) {
    const response = await fetch(path, { cache: "no-store" });
    if (!response.ok) {
        throw new Error(path + ": HTTP " + response.status);
    }
    return await response.text();
}

async function loadCSV(path) {
    const text = await fetchText(path);
    return parseCSV(text);
}

function sortByKey(array, key, order) {
    const direction = (order === "desc") ? -1 : 1;
    return [...array].sort(function (a, b) {
        if (a[key] < b[key]) {
            return -1 * direction;
        }
        if (a[key] > b[key]) {
            return 1 * direction;
        }
        return 0;
    });
}

function innerJoin(leftArray, rightArray, leftKey, rightKey, selector) {
    const rightLookup = new Map();

    rightArray.forEach(function (item) {
        const key = item[rightKey];
        if (!rightLookup.has(key)) {
            rightLookup.set(key, []);
        }
        rightLookup.get(key).push(item);
    });

    const result = [];

    leftArray.forEach(function (leftItem) {
        const matches = rightLookup.get(leftItem[leftKey]);
        if (!matches) {
            return;
        }
        matches.forEach(function (rightItem) {
            if (selector) {
                result.push(selector(leftItem, rightItem));
            } else {
                result.push(Object.assign({}, leftItem, rightItem));
            }
        });
    });

    return result;
}

// Gruppiert nach einem Schluessel; liefert ein Objekt { Schluessel: [Eintraege] }.
function groupBy(data, key) {
    const result = {};
    if (!Array.isArray(data)) {
        return result;
    }
    data.forEach(function (item) {
        const k = item[key];
        if (!result[k]) {
            result[k] = [];
        }
        result[k].push(item);
    });
    return result;
}
