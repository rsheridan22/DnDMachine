import { cpSync, existsSync, readdirSync, renameSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname } from 'node:path';
import { defineConfig, type Plugin } from 'vite';

const here = import.meta.dirname;
/** `vite build --mode artifact` makes the version that runs inside one claude.ai artifact: see artifact/index.html. */
const NAMES: Record<string, string> = {
  campaigns: 'Campaigns',
  characters: 'Characters',
  maps: 'Maps',
  encounters: 'Encounters',
  items: 'Magic items',
  homebrew: 'Homebrew',
  table: 'Party screen',
};
// Each tool is its own page: any folder here with an index.html is one.
const tools = readdirSync(here)
  .filter((d) => !/^(dist|artifact)/.test(d) && existsSync(`${here}/${d}/index.html`))
  .sort((a, b) => Object.keys(NAMES).indexOf(a) - Object.keys(NAMES).indexOf(b));

/** The menu at the top of every page. */
const menu = (artifact: boolean): Plugin => ({
  name: 'menu',
  transformIndexHtml(html, { path }) {
    const at = path.split('/').at(-2) ?? '';
    const up = at ? '../' : './';
    const link = (href: string, name: string, here: boolean) =>
      `<a href="${up}${href}"${here ? ' aria-current="page"' : ''}>${name}</a>`;
    return html.replace(
      '<body>',
      `<body><nav id="main-menu" aria-label="Tools">${[
        link(artifact ? 'home.html' : 'index.html', 'DnDMachine', !at),
        ...tools.map((d) => link(`${d}/index.html`, NAMES[d] ?? d, d === at)),
      ].join(
        '',
      )}</nav><script>{const m=document.getElementById('main-menu'),a=m.querySelector('[aria-current]');if(a)m.scrollLeft=a.offsetLeft-60}</script>`,
    );
  },
});

export default defineConfig(({ mode }) => {
  const artifact = mode === 'artifact';
  const outDir = artifact ? 'dist-artifact' : 'dist';
  return {
    base: './',
    define: { MODE: JSON.stringify(mode) },
    plugins: [
      menu(artifact),
      {
        // pdf.js fetches what it needs for some kinds of pictures by name, so these keep theirs.
        name: 'pdf-pictures',
        closeBundle() {
          if (!existsSync(`${here}/${outDir}`)) return;
          const from = `${dirname(createRequire(import.meta.url).resolve('pdfjs-dist/package.json'))}/wasm`;
          for (const f of readdirSync(from))
            if (/^(openjpeg|jbig2|qcms)|^LICENSE/.test(f) && !/QUICKJS/.test(f))
              cpSync(`${from}/${f}`, `${here}/${outDir}/pdf/${f}${f.includes('.') ? '' : '.txt'}`);
        },
      },
      {
        name: 'artifact-page',
        closeBundle() {
          if (!artifact || !existsSync(`${here}/${outDir}/index.html`)) return;
          renameSync(`${here}/${outDir}/index.html`, `${here}/${outDir}/home.html`);
          cpSync(`${here}/artifact/index.html`, `${here}/${outDir}/index.html`);
        },
      },
    ],
    build: {
      outDir,
      emptyOutDir: true,
      chunkSizeWarningLimit: 1500,
      rolldownOptions: {
        input: { home: 'index.html', ...Object.fromEntries(tools.map((d) => [d, `${d}/index.html`])) },
        // Not every server knows .mjs as a script.
        output: {
          assetFileNames: (a: { names: string[] }) =>
            a.names[0]?.endsWith('.mjs') ? 'assets/[name]-[hash].js' : 'assets/[name]-[hash][extname]',
        },
      },
    },
  };
});
