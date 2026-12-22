// Guía para creadores (la misma que lee un agente de IA en /guias/prompts-creadores.md y /llms.txt)
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import CopyBlock from "./CopyBlock";

export const metadata = {
  title: "Guía para crear juegos y contenido · Riftea",
  description: "Medidas de portada, prompts para crear juegos y contenido con IA, y checklist antes de publicar en Riftea.",
};

// Markdown simple → bloques (títulos, párrafos, listas, tablas y código)
function parse(md) {
  const lines = md.replace(/\r/g, "").split("\n");
  const out = [];
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    if (l.startsWith("```")) {
      const code = [];
      for (i++; i < lines.length && !lines[i].startsWith("```"); i++) code.push(lines[i]);
      out.push({ t: "code", v: code.join("\n") });
    } else if (/^#{1,3} /.test(l)) out.push({ t: "h" + l.indexOf(" "), v: l.replace(/^#+ /, "") });
    else if (l.startsWith("|")) {
      const rows = [];
      for (; i < lines.length && lines[i].startsWith("|"); i++) {
        if (/^\|\s*-/.test(lines[i])) continue;
        rows.push(lines[i].split("|").slice(1, -1).map((c) => c.trim()));
      }
      i--;
      out.push({ t: "table", v: rows });
    } else if (/^(\d+\.|-) /.test(l)) {
      const items = [];
      const ordered = /^\d+\./.test(l);
      for (; i < lines.length && /^(\d+\.|-) /.test(lines[i]); i++) items.push(lines[i].replace(/^(\d+\.|-) (\[ \] )?/, ""));
      i--;
      out.push({ t: ordered ? "ol" : "ul", v: items });
    } else if (l.trim()) out.push({ t: "p", v: l });
  }
  return out;
}

// **negrita**, `código` y \[escapes\]
function Inline({ text }) {
  const clean = text.replace(/\\([[\]*_`#|-])/g, "$1");
  const parts = clean.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return parts.map((p, i) =>
    p.startsWith("**") ? <b key={i}>{p.slice(2, -2)}</b> : p.startsWith("`") ? <code key={i} className="rounded bg-hover px-1">{p.slice(1, -1)}</code> : p
  );
}

export default async function GuiaCreadores() {
  const md = await readFile(join(process.cwd(), "public/guias/prompts-creadores.md"), "utf8");
  const blocks = parse(md);
  return (
    <div className="min-h-screen bg-app app-glow text-fg">
      <article className="mx-auto max-w-3xl space-y-4 px-4 py-8 pb-24 text-[15px] leading-relaxed">
        <a href="/guias/prompts-creadores.md" className="inline-block rounded-full border border-line bg-card px-3 py-1 text-xs text-muted hover:text-fg">
          🤖 Versión en texto para agentes de IA
        </a>
        {blocks.map((b, i) =>
          b.t === "h1" ? <h1 key={i} className="text-3xl font-extrabold">{b.v}</h1>
          : b.t === "h2" ? <h2 key={i} className="pt-4 text-2xl font-bold">{b.v}</h2>
          : b.t === "h3" ? <h3 key={i} className="pt-2 text-lg font-bold">{b.v}</h3>
          : b.t === "code" ? <CopyBlock key={i} text={b.v} />
          : b.t === "ul" ? <ul key={i} className="list-disc space-y-1 pl-6">{b.v.map((x, j) => <li key={j}><Inline text={x} /></li>)}</ul>
          : b.t === "ol" ? <ol key={i} className="list-decimal space-y-1 pl-6">{b.v.map((x, j) => <li key={j}><Inline text={x} /></li>)}</ol>
          : b.t === "table" ? (
            <div key={i} className="overflow-x-auto rounded-xl border border-line">
              <table className="w-full text-sm">
                <tbody>
                  {b.v.map((r, j) => (
                    <tr key={j} className={j === 0 ? "bg-hover font-semibold" : "border-t border-line"}>
                      {r.map((c, k) => <td key={k} className="px-3 py-2 align-top"><Inline text={c} /></td>)}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
          : <p key={i} className="text-muted-fg"><Inline text={b.v} /></p>
        )}
      </article>
    </div>
  );
}
