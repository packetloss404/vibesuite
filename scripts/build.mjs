import { build, context } from 'esbuild';
import { mkdir, readFile, writeFile, copyFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export async function buildFrontend({ watch = false } = {}) {
  const options = {
    absWorkingDir: root, entryPoints: ['src/main.jsx'], bundle: true,
    outdir: 'dist/assets', entryNames: '[name]-[hash]', assetNames: '[name]-[hash]',
    format: 'esm', target: ['es2022'], minify: true, metafile: true,
    define: { 'process.env.NODE_ENV': '"production"' },
    loader: { '.woff2': 'file', '.woff': 'file' },
    plugins: [{ name: 'html-shell', setup(builder) {
      builder.onLoad({ filter: /[\\/]src[\\/]main\.jsx$/ }, async (args) => ({
        contents: await readFile(args.path, 'utf8'), loader: 'jsx',
        watchFiles: [resolve(root, 'index.html'), resolve(root, 'favicon.svg')],
      }));
      builder.onEnd(async (result) => {
        if (result.errors.length) return;
        const files = Object.keys(result.metafile.outputs).map((p) => p.replaceAll('\\', '/'));
        const script = files.find((p) => p.endsWith('.js'));
        const css = files.find((p) => p.endsWith('.css'));
        if (!script || !css) throw new Error('Build did not produce JS and CSS');
        const template = await readFile(resolve(root, 'index.html'), 'utf8');
        if (!template.includes('<!-- app-assets -->')) throw new Error('Missing asset marker in index.html');
        const html = template.replace('<!-- app-assets -->', `<script type="module" src="/${script.replace(/^dist\//, '')}"></script>`)
          .replace('</head>', `<link rel="stylesheet" href="/${css.replace(/^dist\//, '')}" />\n</head>`);
        await mkdir(resolve(root, 'dist'), { recursive: true });
        await writeFile(resolve(root, 'dist/index.html'), html);
        await copyFile(resolve(root, 'favicon.svg'), resolve(root, 'dist/favicon.svg'));
      });
    } }],
  };
  if (watch) {
    const ctx = await context(options);
    try { await ctx.rebuild(); await ctx.watch(); return ctx; }
    catch (error) { await ctx.dispose(); throw error; }
  }
  await build(options);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await buildFrontend();
  console.log('Frontend built in dist/ with local, versioned assets.');
}
