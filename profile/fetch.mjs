// Reads the public GitHub numbers for config.username and saves them to data/github.json.
import { mkdir, readFile, writeFile } from "node:fs/promises";

const dir = new URL("./", import.meta.url);
const { username: login } = JSON.parse(await readFile(new URL("config.json", dir), "utf8"));
const token = process.env.GITHUB_TOKEN;
if (!token) {
  console.log("No GITHUB_TOKEN set: skipping the fetch. Cards will show sample data.");
  process.exit(0);
}

const gql = async (query, variables) => {
  const res = await fetch("https://api.github.com/graphql", {
    method: "POST",
    headers: { authorization: `bearer ${token}`, "content-type": "application/json", "user-agent": "profile-cards" },
    body: JSON.stringify({ query, variables }),
  });
  const json = await res.json();
  if (!res.ok || json.errors || !json.data?.user) throw new Error(JSON.stringify(json.errors ?? json));
  return json.data.user;
};

const base = await gql(
  `query($login:String!){user(login:$login){createdAt followers{totalCount} pullRequests{totalCount} issues{totalCount} contributionsCollection{contributionYears}}}`,
  { login }
);

const repos = [];
for (let after = null; ; ) {
  const { repositories: r } = await gql(
    `query($login:String!,$after:String){user(login:$login){repositories(first:100,after:$after,ownerAffiliations:OWNER,privacy:PUBLIC){
      pageInfo{hasNextPage endCursor}
      nodes{isFork stargazerCount languages(first:20,orderBy:{field:SIZE,direction:DESC}){edges{size node{name}}}}}}}`,
    { login, after }
  );
  repos.push(...r.nodes);
  if (!r.pageInfo.hasNextPage) break;
  after = r.pageInfo.endCursor;
}

// The calendar includes private work only as anonymous counts, and only if the profile setting allows it.
const years = [];
for (const year of [...base.contributionsCollection.contributionYears].sort()) {
  const { contributionsCollection: c } = await gql(
    `query($login:String!,$from:DateTime!,$to:DateTime!){user(login:$login){contributionsCollection(from:$from,to:$to){
      totalCommitContributions contributionCalendar{totalContributions weeks{contributionDays{date contributionCount}}}}}}`,
    { login, from: `${year}-01-01T00:00:00Z`, to: `${year}-12-31T23:59:59Z` }
  );
  years.push({
    year,
    total: c.contributionCalendar.totalContributions,
    commits: c.totalCommitContributions,
    days: c.contributionCalendar.weeks.flatMap((w) => w.contributionDays.map((d) => [d.date, d.contributionCount])),
  });
}

const languages = {};
for (const r of repos) if (!r.isFork) for (const e of r.languages.edges) languages[e.node.name] = (languages[e.node.name] ?? 0) + e.size;

const out = {
  today: new Date().toISOString().slice(0, 10),
  createdAt: base.createdAt.slice(0, 10),
  followers: base.followers.totalCount,
  pullRequests: base.pullRequests.totalCount,
  issues: base.issues.totalCount,
  repos: repos.length,
  stars: repos.reduce((n, r) => n + r.stargazerCount, 0),
  languages,
  years,
};
await mkdir(new URL("data/", dir), { recursive: true });
await writeFile(new URL("data/github.json", dir), JSON.stringify(out));
console.log(`Saved ${years.reduce((n, y) => n + y.total, 0)} contributions, ${out.repos} public repos.`);
