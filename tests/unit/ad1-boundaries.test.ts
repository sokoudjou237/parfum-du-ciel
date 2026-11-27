import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = path.resolve(__dirname, '../..');
const SRC_ROOT = path.join(ROOT, 'src');

function collectTsFiles(dir: string): string[] {
  if (!fs.existsSync(dir)) {
    return [];
  }
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  const files: string[] = [];

  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...collectTsFiles(fullPath));
    } else if (entry.isFile() && /\.(ts|tsx)$/.test(entry.name)) {
      files.push(fullPath);
    }
  }
  return files;
}

export function extractImportSpecifiers(source: string): string[] {
  const specifiers: string[] = [];
  const patterns = [
    /(?:import|export)\s+(?:[^'"]*?\s+from\s+)?['"]([^'"]+)['"]/g,
    /\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)/g,
    /\brequire\s*\(\s*['"]([^'"]+)['"]\s*\)/g,
  ];
  for (const regex of patterns) {
    for (const match of source.matchAll(regex)) {
      if (match[1]) {
        specifiers.push(match[1]);
      }
    }
  }
  return specifiers;
}

function resolveToSrcRelative(fromFile: string, specifier: string): string | null {
  if (specifier.startsWith('@/')) {
    return specifier.slice(2);
  }
  if (specifier.startsWith('.')) {
    const resolved = path.resolve(path.dirname(fromFile), specifier);
    const rel = path.relative(SRC_ROOT, resolved).replaceAll('\\', '/');
    return rel.startsWith('..') ? null : rel;
  }
  return null;
}

function isModuleInternalPath(srcRelativePath: string): boolean {
  const match = srcRelativePath.match(/^modules\/[^/]+\/(.+)$/);
  if (!match) {
    return false;
  }
  const rest = match[1];
  return rest !== 'index' && rest !== 'index.ts' && rest !== 'index.tsx';
}

describe('AD-1 modular boundaries & prohibited patterns', () => {
  it('prevents src/modules/** from importing src/infra/**', () => {
    const moduleFiles = collectTsFiles(path.join(SRC_ROOT, 'modules'));
    expect(moduleFiles.length).toBeGreaterThan(0);

    for (const file of moduleFiles) {
      const content = fs.readFileSync(file, 'utf8');
      const imports = extractImportSpecifiers(content);
      for (const specifier of imports) {
        const srcRel = resolveToSrcRelative(file, specifier);
        expect(srcRel ?? specifier, `${file} imports forbidden infra module: ${specifier}`).not.toMatch(
          /^infra(?:\/|$)/,
        );
      }
    }
  });

  it('prevents src/app/** and src/components/** from importing src/infra/** or module internals', () => {
    const surfaceFiles = [
      ...collectTsFiles(path.join(SRC_ROOT, 'app')),
      ...collectTsFiles(path.join(SRC_ROOT, 'components')),
    ];
    expect(surfaceFiles.length).toBeGreaterThan(0);

    for (const file of surfaceFiles) {
      const content = fs.readFileSync(file, 'utf8');
      const imports = extractImportSpecifiers(content);
      for (const specifier of imports) {
        const srcRel = resolveToSrcRelative(file, specifier);
        if (!srcRel) {
          continue;
        }
        expect(srcRel, `${file} directly imports infra: ${specifier}`).not.toMatch(/^infra(?:\/|$)/);
        expect(isModuleInternalPath(srcRel), `${file} imports module internals: ${specifier}`).toBe(
          false,
        );
      }
    }
  });

  it('detects dynamic import() and require() specifiers cleanly', () => {
    const sample = `
      import foo from '@/infra/db';
      const dyn = import('../infra/pdf/react-pdf-renderer');
      const req = require('../modules/settings/schema');
    `;
    expect(extractImportSpecifiers(sample)).toEqual([
      '@/infra/db',
      '../infra/pdf/react-pdf-renderer',
      '../modules/settings/schema',
    ]);
  });

  it('uses src/proxy.ts instead of deprecated middleware.ts', () => {
    expect(fs.existsSync(path.join(ROOT, 'src/proxy.ts'))).toBe(true);
    expect(fs.existsSync(path.join(ROOT, 'src/middleware.ts'))).toBe(false);
    expect(fs.existsSync(path.join(ROOT, 'middleware.ts'))).toBe(false);
  });

  it('never uses drizzle-zod or disabled:opacity-50', () => {
    const pkgRaw = fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8');
    expect(pkgRaw).not.toContain('drizzle-zod');

    const srcFiles = collectTsFiles(SRC_ROOT);
    for (const file of srcFiles) {
      const content = fs.readFileSync(file, 'utf8');
      expect(content, `${file} contains disabled:opacity-50`).not.toContain('disabled:opacity-50');
      expect(content, `${file} imports drizzle-zod`).not.toContain('drizzle-zod');
    }
  });

  it('prevents "use client" components from pulling node:* built-ins via runtime imports', () => {
    const srcFiles = collectTsFiles(SRC_ROOT);
    const hasNodeImport = (filePath: string, visited = new Set<string>()): boolean => {
      if (visited.has(filePath) || !fs.existsSync(filePath)) {
        return false;
      }
      visited.add(filePath);
      const source = fs.readFileSync(filePath, 'utf8');
      // Strip `import type ...` lines before checking runtime dependencies
      const runtimeSource = source.replace(/^import\s+type\b[^;]*;?\s*$/gm, '');
      const specifiers = extractImportSpecifiers(runtimeSource);
      for (const spec of specifiers) {
        if (spec.startsWith('node:')) {
          return true;
        }
        const rel = resolveToSrcRelative(filePath, spec);
        if (!rel) {
          continue;
        }
        const candidates = [
          path.join(SRC_ROOT, rel),
          path.join(SRC_ROOT, `${rel}.ts`),
          path.join(SRC_ROOT, `${rel}.tsx`),
          path.join(SRC_ROOT, rel, 'index.ts'),
        ];
        for (const candidate of candidates) {
          if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
            if (hasNodeImport(candidate, visited)) {
              return true;
            }
          }
        }
      }
      return false;
    };

    for (const file of srcFiles) {
      const content = fs.readFileSync(file, 'utf8');
      if (/^\s*['"]use client['"]\s*;?/.test(content)) {
        expect(hasNodeImport(file), `${file} pulls node:* into browser bundle`).toBe(false);
      }
    }
  });
});
