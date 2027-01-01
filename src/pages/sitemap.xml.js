import { getCollection } from "astro:content";
import benchData from "../data/benchmarks/rtx5070ti-12g.json";

export async function GET({ site }) {
  const base = site ?? new URL("https://yourskenny.top");
  const projects = (await getCollection("projects")).filter((p) => !p.data.hidden);
  const posts = (await getCollection("blog")).filter((b) => !b.data.hidden);

  const paths = [
    "/",
    "/notes/",
    "/nocturne/",
    "/benchmarks/",
    "/archive/",
    "/projects/",
    "/blog/",
    "/courses/",
    "/interview/",
    "/research/",
    "/about/",
    ...benchData.entries.map((entry) => `/benchmarks/${entry.slug}/`),
    ...projects.map((project) => `/projects/${project.id}/`),
    ...posts.map((post) => `/blog/${post.id}/`)
  ];

  const urls = paths
    .map((path) => `<url><loc>${new URL(path, base).toString()}</loc></url>`)
    .join("");

  return new Response(
    `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  ${urls}
</urlset>`,
    {
      headers: {
        "Content-Type": "application/xml; charset=utf-8"
      }
    }
  );
}
