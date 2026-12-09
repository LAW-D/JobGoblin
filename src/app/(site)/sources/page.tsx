import { SOURCES } from "@/lib/sources";

export const metadata = { title: "Sources and credits", description: "The research, data and open-source work behind JobGoblin." };

const CREDITS: [string, string, string][] = [
  ["Next.js and React", "MIT License", "https://nextjs.org"],
  ["Supabase (supabase-js, @supabase/ssr)", "MIT License", "https://supabase.com"],
  ["City and town locations: GeoNames, via all-the-cities", "Creative Commons Attribution 4.0", "https://www.geonames.org"],
  ["U.S. state shapes: U.S. Census Bureau, via us-atlas", "Public domain (us-atlas: ISC License)", "https://github.com/topojson/us-atlas"],
  ["d3-geo and topojson-client (drawing the maps)", "ISC License", "https://d3js.org/d3-geo"],
  ["Claude by Anthropic", "Commercial API", "https://www.anthropic.com"],
  ["Stripe Payment Links", "Commercial service", "https://stripe.com"],
  ["pdfmake (PDF downloads)", "MIT License", "https://pdfmake.github.io"],
  ["docx (Word downloads)", "MIT License", "https://docx.js.org"],
  ["Gabarito typeface", "SIL Open Font License 1.1", "https://github.com/naipefoundry/gabarito"],
  ["Instrument Sans typeface", "SIL Open Font License 1.1", "https://github.com/Instrument/instrument-sans"],
  ["JSearch by OpenWeb Ninja (Google for Jobs listings)", "Commercial API", "https://www.openwebninja.com"],
  ["USAJOBS (federal job listings)", "Public U.S. government API", "https://developer.usajobs.gov"],
];


export default function Sources() {
  return (
    <>
      <header className="page-head"><div className="wrap narrow">
        <p className="eyebrow">Sources and credits</p>
        <h1>Where our facts come from</h1>
        <p className="lead">Every statistic on this site links here. JobGoblin&apos;s logo, illustrations, copy and code are original work; the tools and typefaces below are used under their licenses.</p>
      </div></header>
      <div className="wrap narrow prose">
        <h2>Research and data</h2>
        <ol className="srclist">
          {SOURCES.map((s) => (
            <li key={s.id} id={s.id}><b>{s.org}. <a href={s.url} rel="noopener noreferrer" target="_blank">{s.label}</a> ({s.year}).</b>{s.note && <small>{s.note}</small>}</li>
          ))}
        </ol>
        <h2>Software, services and typefaces</h2>
        <div className="table-scroll"><table>
          <thead><tr><th scope="col">Work</th><th scope="col">License or terms</th></tr></thead>
          <tbody>{CREDITS.map(([w, l, u]) => <tr key={w}><td><a href={u} rel="noopener noreferrer" target="_blank">{w}</a></td><td>{l}</td></tr>)}</tbody>
        </table></div>
        <h2>Company logos</h2>
        <p>Job cards show each employer&apos;s own logo so students can recognize who is hiring. Logos belong to their companies and are shown only to identify them. They come from the job listing itself (JSearch), the company website&apos;s icon (via Google&apos;s favicon service) or, when the site owner turns it on, <a href="https://brandfetch.com/developers/logo-api" rel="noopener noreferrer" target="_blank">Brandfetch&apos;s Logo API</a>. The banner drawings on the cards are original illustrations.</p>
      </div>
    </>
  );
}
