/*
Bulk CSV import planning for the prototype backend (by kerb0y).

The import format matches the CSV export format exactly
(product_id, sku, product_name, price_idr, stock, channel,
data_label), so a file produced by GET /api/v1/export/csv can be
re-imported. Export writes one row per product per channel, so
rows that share a product_id are merged into one product carrying
all of those channel labels instead of creating duplicates.

This module is pure: it parses and validates the CSV text against
the products already in the database and returns the products to
create plus per-row errors. server.js persists the result. Every
imported product is labelled dummy, whatever data_label the file
claims, and channels are labels only: importing never talks to
Shopee, Tokopedia, or Carousell and never uses seller credentials.
*/

const IMPORT_CHANNELS = ["Shopee", "Tokopedia", "Carousell"];
const ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/;

// Minimal CSV parser: quoted fields, escaped quotes (""), commas
// and newlines inside quotes, CRLF or LF line endings, optional
// UTF-8 BOM. Returns records with their 1-based line numbers so
// error messages can point at the offending row in the file.
function parseCsv(text) {
  const source = String(text ?? "").replace(/^\uFEFF/, "");
  const records = [];
  let field = "";
  let record = [];
  let inQuotes = false;
  let line = 1;
  let recordLine = 1;

  const endField = () => {
    record.push(field);
    field = "";
  };
  const endRecord = () => {
    endField();
    records.push({ line: recordLine, values: record });
    record = [];
  };

  for (let i = 0; i < source.length; i += 1) {
    const ch = source[i];
    if (inQuotes) {
      if (ch === '"') {
        if (source[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        if (ch === "\n") line += 1;
        field += ch;
      }
    } else if (ch === '"' && field === "") {
      inQuotes = true;
    } else if (ch === ",") {
      endField();
    } else if (ch === "\r") {
      if (source[i + 1] === "\n") i += 1;
      endRecord();
      line += 1;
      recordLine = line;
    } else if (ch === "\n") {
      endRecord();
      line += 1;
      recordLine = line;
    } else {
      field += ch;
    }
  }
  if (inQuotes) {
    throw new Error("Format CSV tidak valid: ada tanda kutip yang tidak tertutup.");
  }
  if (field !== "" || record.length > 0) endRecord();
  return records;
}

function parsePriceIdr(raw) {
  const text = String(raw ?? "").trim().replace(/\s+/g, "");
  // Plain digits, or Indonesian thousand separators (1.401.000).
  if (/^\d+$/.test(text)) return Number(text);
  if (/^\d{1,3}(\.\d{3})+$/.test(text)) return Number(text.replace(/\./g, ""));
  return NaN;
}

function canonicalChannel(raw) {
  const text = String(raw ?? "").trim();
  if (!text) return "";
  return IMPORT_CHANNELS.find((c) => c.toLowerCase() === text.toLowerCase()) || null;
}

// Plan a bulk import. existingProducts is the current inventory;
// the result lists the new products to append, how many CSV rows
// were accepted, and one error entry per skipped row.
function planCsvImport(csvText, existingProducts) {
  const records = parseCsv(csvText).filter(
    (r) => r.values.some((v) => String(v).trim() !== "")
  );
  if (records.length === 0) {
    throw new Error("File CSV kosong. Isi file dengan header dan baris produk contoh.");
  }

  const headers = records[0].values.map((h) => String(h).trim().toLowerCase());
  const column = (...names) => {
    for (const name of names) {
      const idx = headers.indexOf(name);
      if (idx !== -1) return idx;
    }
    return -1;
  };
  const idx = {
    product_id: column("product_id"),
    sku: column("sku"),
    product_name: column("product_name", "name"),
    price_idr: column("price_idr", "price"),
    stock: column("stock"),
    channel: column("channel"),
  };
  if (idx.product_name === -1 || idx.price_idr === -1 || idx.stock === -1) {
    throw new Error(
      "Header CSV harus memuat kolom product_name, price_idr, dan stock " +
        "(format yang sama dengan export: product_id, sku, product_name, price_idr, stock, channel, data_label)."
    );
  }
  const dataRecords = records.slice(1);
  if (dataRecords.length === 0) {
    throw new Error("File CSV hanya berisi header, belum ada baris produk.");
  }

  const existingIds = new Set((existingProducts || []).map((p) => p.id));
  const plannedById = new Map();
  const productsToCreate = [];
  const errors = [];
  let importedRows = 0;
  let nextNumber = (existingProducts || []).length + 1;

  const generateId = () => {
    let id = `DUMMY-${String(nextNumber).padStart(3, "0")}`;
    while (existingIds.has(id) || plannedById.has(id)) {
      nextNumber += 1;
      id = `DUMMY-${String(nextNumber).padStart(3, "0")}`;
    }
    nextNumber += 1;
    return id;
  };

  for (const { line, values } of dataRecords) {
    const rowErrors = [];
    if (values.length > headers.length) {
      errors.push({ row: line, reason: "jumlah kolom lebih banyak dari header" });
      continue;
    }
    const get = (i) => (i === -1 ? "" : String(values[i] ?? "").trim());

    const name = get(idx.product_name);
    if (name.length < 3 || name.length > 120) {
      rowErrors.push("product_name wajib diisi (3-120 karakter)");
    }
    const price = parsePriceIdr(get(idx.price_idr));
    if (!Number.isInteger(price) || price <= 0) {
      rowErrors.push("price_idr harus angka bulat lebih dari 0");
    }
    const stockText = get(idx.stock);
    const stock = /^\d+$/.test(stockText) ? Number(stockText) : NaN;
    if (!Number.isInteger(stock) || stock < 0) {
      rowErrors.push("stock harus angka bulat 0 atau lebih");
    }
    const channelRaw = get(idx.channel);
    const channel = canonicalChannel(channelRaw);
    if (channel === null) {
      rowErrors.push(
        `channel tidak dikenal: ${channelRaw} (gunakan Shopee, Tokopedia, atau Carousell)`
      );
    }
    const requestedId = get(idx.product_id) || get(idx.sku);
    if (requestedId && !ID_PATTERN.test(requestedId)) {
      rowErrors.push(`product_id tidak valid: ${requestedId}`);
    }
    if (rowErrors.length > 0) {
      errors.push({ row: line, reason: rowErrors.join("; ") });
      continue;
    }

    if (requestedId && existingIds.has(requestedId)) {
      errors.push({ row: line, reason: `product_id ${requestedId} sudah ada` });
      continue;
    }

    if (requestedId && plannedById.has(requestedId)) {
      // Same product on another channel row (the export shape):
      // merge the channel label when the core fields agree.
      const planned = plannedById.get(requestedId);
      if (planned.name !== name || planned.price !== price || planned.stock !== stock) {
        errors.push({
          row: line,
          reason: `product_id ${requestedId} bentrok dengan baris sebelumnya (nama, harga, atau stok berbeda)`,
        });
        continue;
      }
      if (channel && !planned.channels.includes(channel)) planned.channels.push(channel);
      importedRows += 1;
      continue;
    }

    const product = {
      id: requestedId || generateId(),
      name,
      price,
      stock,
      availability: stock === 0 ? "habis" : stock <= 5 ? "menipis" : "tersedia",
      channels: channel ? [channel] : [],
      data_label: "dummy",
    };
    plannedById.set(product.id, product);
    productsToCreate.push(product);
    importedRows += 1;
  }

  return { productsToCreate, importedRows, errors };
}

module.exports = { parseCsv, planCsvImport, IMPORT_CHANNELS };
