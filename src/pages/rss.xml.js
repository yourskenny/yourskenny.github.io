import { getCollection } from "astro:content";

export async function GET({ site }) {
  const base = site ?? new URL("https://yourskenny.top");
  const posts = (await getCollection("blog"))
    .filter((p) => !p.data.hidden)
    .sort((a, b) => b.data.date.valueOf() - a.data.date.valueOf());

  const items = posts
    .map((post) => {
      const link = new URL(`/blog/${post.id}/`, base).toString();
      return `<item>
        <title><![CDATA[${post.data.title}]]></title>
        <description><![CDATA[${post.data.description}]]></description>
        <link>${link}</link>
        <guid>${link}</guid>
        <pubDate>${post.data.date.toUTCString()}</pubDate>
      </item>`;
    })
    .join("");

  return new Response(
    `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
  <channel>
    <title>yourskenny // 人工智能系统与推理工程记录</title>
    <description>开源推理引擎补丁、12GB 显存基准测试数据与多智能体工程技术报告</description>
    <link>${new URL("/", base).toString()}</link>
    ${items}
  </channel>
</rss>`,
    {
      headers: {
        "Content-Type": "application/rss+xml; charset=utf-8"
      }
    }
  );
}
