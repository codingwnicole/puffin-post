# Automatic thread summaries ("Story so far")

A short summary on each tracked Tumblr thread, updated when someone posts, so a writer can pick a thread up again without rereading it. Off by default. The writer can edit it, and an edited summary is never overwritten.

## Reading the thread

Checked against Tumblr's API docs (https://github.com/tumblr/docs) and the API agreement (https://www.tumblr.com/docs/en/api_agreement). No live key was available, so real responses are untested.

- `GET /v2/blog/{blog}/posts?id=…&npf=true&reblog_info=true` returns the newest reply with a `trail`: every earlier post in that reblog chain, oldest first, with its text. One request usually covers a whole thread.
- Each branch of a thread has its own chain, so two partners' replies to one starter never mix.
- Tumblr can shorten a trail. `src/summaries/chain.ts` then asks for the oldest post it did get and carries on back to the starter, up to 6 requests a thread.
- A deleted blog leaves a trail item with its text but no blog or post id (`broken_blog_name`). The text is used and the author is shown to the model as "a blog that no longer exists".
- Posts that can't be fetched (403, 404, 410) become a marked gap. The model is told not to fill it, and the writer sees "Some posts couldn't be read".
- `/notes` reblog notes have no post text, so they can't be the source.
- Tags and posting order don't matter: the chain comes from reblog links. A renamed blog is followed by post id in the trail; this is inferred from the docs and untested.
- Limits: 1,000 requests an hour and 5,000 a day for the whole app, shared with the refresh. Summaries use at most 10 requests per half-hour run and stop when Tumblr says to slow down.

Agreement terms that shaped the design: no page scraping, and no keeping post content longer than three days without asking again. Post text is read, sent to the model, and dropped. Only the summary, the last post id and counts are stored.

## Methods compared

| | Quality on the sample threads | Cost | Privacy | Main problem |
|---|---|---|---|---|
| Pick existing sentences, no AI | Poor. On the 22-post sample it never mentions the poisoning, the contract or the chapel | Free | Nothing leaves the site | Fiction has no topic sentences, and storing quotes runs into the three-day rule |
| Model in the browser (Chrome Summarizer) | Not tested | Free | Stays on the device | Desktop Chrome only, 22 GB free disk, nothing for phones, Safari or Firefox, can't run in the background |
| Self-hosted open model | Same models as below | A server with a GPU, every month | Best | No such server exists, and one costs more than the rest of the site |
| **Open model on Workers AI (chosen)** | Mostly right, small slips | Free up to 10,000 neurons a day | Text goes to Cloudflare, which already hosts the site and says it doesn't keep or train on it | Shared daily allowance |
| Commercial API (Claude, GPT, Gemini) | Probably best, not tested | Paid | Text goes to another company | Needs a paid account. Free substitute: the row above |

Model: `@cf/google/gemma-4-26b-a4b-it` (Apache 2.0). GLM 4.7 Flash was faster and invented a character. Upgrade path: change `SUMMARY_MODEL`; each row records the method that wrote it.

## How it works

1. The half-hourly cron runs the Tumblr refresh, then `runSummaries`.
2. What is due is a query, not a queue: threads whose newest post isn't the one the summary covers. A backlog, a new reply and a retry are the same query, so nothing is queued twice. Page loads never wait for it.
3. One thread per writer comes before anyone's second, five threads a run.
4. A new thread sends all its posts, in chunks. After that only the old summary and the new posts are sent. If the last covered post is no longer in the chain, it starts over.
5. The reply must be JSON, must not contain a name the posts don't, and must not copy 12 or more words in a row. A rejected reply is tried once more, then left for later.
6. Failures wait 30 minutes, doubling to a day. The old summary and the thread stay as they were. No notifications are sent.
7. The site stops itself at 9,000 neurons a day, below the free 10,000.

Whose turn it is, and why, comes from the tracker's own data and not from the model.

## The writer's controls

Account switch and one switch per RP in Settings; edit, write again, and remove in thread details. Saving an edit sets `edited_at`, and every automatic write has `edited_at IS NULL` in its `WHERE`. When a post arrives later, the writer is offered "Add the new post" and has to confirm. Turning the account switch off deletes the automatic summaries and keeps the edited ones. Summaries are scoped by workspace, included in the CSV export, and deleted with the thread or account.

## Left out

- A recap from one character's point of view: the samples already show slips about who knows what.
- Manual threads: there are no posts to read.
- An admin screen for usage: the `summary_usage` table has it.

## Not proven

- Real Tumblr responses: shortened trails, renamed blogs, blank reblogs.
- The model called from this Worker. Samples were run in Cloudflare's public Playground, where thinking can't be turned off, so speed and neuron use are estimates.
- Quality on real, long RP posts.
- Whether a stored AI paraphrase counts as "content" under the three-day rule. That is a reading of the terms, not legal advice.

## Before switching it on

It is hidden as of 2026-12-22, and the privacy page says threads are not sent to any AI service. Replace section 11 of the Privacy Policy with this, add Workers AI to the Cookie Notice's service list and summaries to section 3, set a new effective date, and check it against Cloudflare's [data usage page](https://developers.cloudflare.com/workers-ai/platform/data-usage/) again. After the first run, confirm the AI Gateway log in the Cloudflare dashboard is empty: logging is off per request (`collectLog: false`), which has not been tested live.

> Thread summaries use AI. They are off by default, and no thread is sent to the AI model unless the account holder turns them on in Settings. They are not available in shared workspaces, because one member cannot agree for another. If you turn them on:
>
> - What is sent: the text of the tracked Tumblr threads you include, the blog names on each post, and the summary so far. This includes posts written by your partners, who have not agreed to it through us. Please ask them first. Notes and drafts are not sent.
> - Who receives it: Cloudflare, which runs the model (Gemma, made by Google) on its own servers through a service called Workers AI.
> - Training: we do not use your writing or your partners' writing to train AI. Cloudflare states that it does not use content processed by Workers AI to train AI models (developers.cloudflare.com/workers-ai/platform/data-usage).
> - What is kept: we store the summary and not the text we sent to get it. Cloudflare states that it keeps the text only as long as needed to provide the service, except where its legal obligations or agreements require more. It may keep technical records such as times and sizes, without the text.
> - Your control: you can leave out an RP, and edit or remove any summary. Turning summaries off stops all sending and deletes the ones you have not edited.

Partners never agreed to any of this. Ideas not built: a list where a blog's owner can opt it out for everyone, and asking the writer to confirm they checked with their partners.
