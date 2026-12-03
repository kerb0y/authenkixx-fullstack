/*
Data Science outputs loader for the Full-Stack backend (Phase 1 + forecast).

The backend serves Data Science results as files, not as a live API:
it reads data-science/outputs/business_summary.json,
baseline_model.json, and (since the forecast step) forecast_model.json.
The directory is resolved in this order:

1. An explicit directory passed to loadDsOutputs(dir), or the
   DS_OUTPUTS_DIR environment variable when set. Explicit wins:
   if it points at a missing directory, the result is
   available=false (this is what the tests check).
2. Otherwise, the sibling folder ../../data-science/outputs from
   fullstack/backend (local development, where the three repos sit
   next to each other in the same prototype root).
3. Otherwise, the bundled snapshot in backend/data/ds_outputs/
   (a copy of the DS outputs committed in this repo). This is the
   path Railway uses, because on Railway each service is built
   from its own repo alone and the sibling folder does not exist.
   Without this fallback, GET /api/v1/insights on Railway would
   only show inventory data with data_science: null.

If business_summary.json or baseline_model.json is missing or
unreadable in the chosen directory, this returns available=false
with both outputs null, so GET /api/v1/insights can still return
the inventory-only insights with a clear note instead of
crashing. forecast_model.json is optional: when it is missing or
unreadable, forecast_model is null and the endpoint still serves
the other two files. All values served here are dummy data: the
source files carry data_label "dummy", and the backend preserves
that label.
*/
const fs = require("fs");
const path = require("path");

const DEFAULT_DS_OUTPUTS_DIR = path.join(
  __dirname,
  "..",
  "..",
  "..",
  "data-science",
  "outputs"
);

const BUNDLED_DS_OUTPUTS_DIR = path.join(
  __dirname,
  "..",
  "data",
  "ds_outputs"
);

function resolveDsOutputsDir(envDir) {
  if (envDir) return path.resolve(envDir);
  return DEFAULT_DS_OUTPUTS_DIR;
}

// Return the first directory in `dirs` that contains
// business_summary.json, or null when none of them does.
function pickDsOutputsDir(dirs) {
  for (const dir of dirs) {
    try {
      if (fs.existsSync(path.join(dir, "business_summary.json"))) {
        return dir;
      }
    } catch {
      // A directory we cannot read counts as missing; try the next.
    }
  }
  return null;
}

function readJsonFile(file) {
  return JSON.parse(fs.readFileSync(file, "utf-8"));
}

function readOptionalJsonFile(file) {
  try {
    return { value: readJsonFile(file), error: null };
  } catch (err) {
    return { value: null, error: err.message };
  }
}

function loadDsOutputs(dir) {
  const explicit = dir || process.env.DS_OUTPUTS_DIR;
  const sourceDir = explicit
    ? path.resolve(explicit)
    : pickDsOutputsDir([DEFAULT_DS_OUTPUTS_DIR, BUNDLED_DS_OUTPUTS_DIR]) ||
      DEFAULT_DS_OUTPUTS_DIR;
  try {
    const businessSummary = readJsonFile(
      path.join(sourceDir, "business_summary.json")
    );
    const baselineModel = readJsonFile(
      path.join(sourceDir, "baseline_model.json")
    );
    const forecast = readOptionalJsonFile(
      path.join(sourceDir, "forecast_model.json")
    );
    return {
      available: true,
      business_summary: businessSummary,
      baseline_model: baselineModel,
      forecast_model: forecast.value,
      forecast_available: forecast.value !== null,
      forecast_error: forecast.error,
      source_dir: sourceDir,
      error: null,
    };
  } catch (err) {
    return {
      available: false,
      business_summary: null,
      baseline_model: null,
      forecast_model: null,
      forecast_available: false,
      forecast_error: null,
      source_dir: sourceDir,
      error: err.message,
    };
  }
}

module.exports = {
  resolveDsOutputsDir,
  pickDsOutputsDir,
  loadDsOutputs,
  DEFAULT_DS_OUTPUTS_DIR,
  BUNDLED_DS_OUTPUTS_DIR,
};
