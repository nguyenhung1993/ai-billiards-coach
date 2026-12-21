const fs = require("fs");
const path = require("path");

const distDir = path.resolve(__dirname, "..", "dist");
const oldNodeModulesDir = path.join(distDir, "assets", "node_modules");
const newVendorDir = path.join(distDir, "assets", "vendor_modules");

if (fs.existsSync(oldNodeModulesDir)) {
  if (fs.existsSync(newVendorDir)) {
    fs.rmSync(newVendorDir, { recursive: true, force: true });
  }
  fs.renameSync(oldNodeModulesDir, newVendorDir);
  console.log("[fix-web-dist] Renamed dist/assets/node_modules -> dist/assets/vendor_modules");
}

function rewriteTextFiles(dir) {
  if (!fs.existsSync(dir)) return;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      rewriteTextFiles(fullPath);
    } else if (/\.(js|html|css|json)$/i.test(entry.name)) {
      const content = fs.readFileSync(fullPath, "utf8");
      if (content.includes("assets/node_modules/")) {
        const updated = content.replace(/assets\/node_modules\//g, "assets/vendor_modules/");
        fs.writeFileSync(fullPath, updated, "utf8");
      }
    }
  }
}

rewriteTextFiles(distDir);
console.log("[fix-web-dist] Rewrote asset references for Cloudflare Pages compatibility.");
