"use strict";

const { readFileSync } = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");

// Client modules are ES modules inside a CommonJS package; a data URL lets
// Node 20 load them without module-syntax detection. Modules that import
// others cannot be loaded this way.
async function importClientModule(relativePath) {
  const source = readFileSync(path.join(root, relativePath), "utf8");
  return import(
    `data:text/javascript;base64,${Buffer.from(source).toString("base64")}`
  );
}

module.exports = { importClientModule };
