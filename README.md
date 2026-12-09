<p align="center">
  <br>
  <a href="https://www.continuumtracker.com"><img src="assets/logo.png" alt="Continuum Tracker" width="300"></a>
  <br>
  <br>
</p>

# Continuum Tracker for coding agents

<p align="center">
  <a href="https://code.claude.com/docs/en/plugins"><img src="https://img.shields.io/badge/Claude%20Code-plugin-orange" alt="Claude Code plugin" /></a>
  <a href="./plugin/.claude-plugin/plugin.json"><img src="https://img.shields.io/badge/version-0.5.3-blue" alt="Version 0.5.3" /></a>
  <a href="./LICENSE"><img src="https://img.shields.io/badge/License-MIT-brightgreen" alt="License: MIT" /></a>
  <a href="https://www.continuumtracker.com"><img src="https://img.shields.io/badge/Continuum%20Tracker-continuumtracker.com-8186FF" alt="Continuum Tracker" /></a>
</p>

**These skills help you decide what features to build next from real customer evidence and the market, and turn that decision into a plan and a build, right inside your coding agent.**

Point your coding agent at your [Continuum Tracker](https://www.continuumtracker.com) account. It reads your products, your customer pain points ranked by evidence and the market research behind each one. Then it writes an analysis PDF that says whether to build and why, a plan your team can approve, a prototype your stakeholders can try, and finally the build. It works in Claude Code, Codex, Antigravity and Grok Build.

---

## Key features

| Capability&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp; | What it means in practice |
| --- | --- |
| **1a. Pick a customer pain point from Continuum Tracker** | Pick one of your open customer pain points, ranked by evidence from your customers and checked against the market. |
| **1b. Or describe any customer pain point** | Describe it in your own words. The agent first looks for a matching pain point in Continuum Tracker. If there is none, it checks your pain point against the market directly, and you can save it to Continuum Tracker afterwards. |
| **2. Analyze it** | You get a PDF with one clear answer: build it now, wait, or collect more evidence first. The answer is backed by what your customers said, how many of them ask for it over time, and the solutions already on the market. |
| **3. Plan and approve** | A plan with a short part for people (use cases, customer journey, decisions, size and risk) and a build plan for your coding agent. It is checked against your code, and nothing is built before you approve it. |
| **4. Prototype, optional** | A clickable page with invented data, so your stakeholders see the change before anyone writes code. Their remarks reach the plan only when you choose. |
| **5. Build** | The approved plan is built task by task in your working folder. The agent asks before every check and commits nothing. |
| **Extra step, decide between options** | Compare two or three pain points in one PDF and get which one to build first and in which order, or neither yet. |
| **Seed your coding agent with evidence** | Your coding agent starts from real data about the customer pain point, not a one-line ticket. Customer quotes, the traction, existing solutions on the market and your product's goals go into the plan, so the agent has the context to build the right thing. Any coding agent can also pull this context itself through the MCP server. |
| **Shared product context for every agent** | Teach your coding agents how your product is developed. They look up your product's vision, north star and goals, what your team works on and has shipped, what your customers ask for most, and the notes your team adds. It is one live, shared source for every agent and every teammate, instead of `.md` files that each repository keeps and that go out of date. |

---

## Agentic product development

Continuum Tracker helps product builders, the founders and product teams who decide what goes into their product, make better decisions. It gives their building process a clear structure, from customer pain point to analysis, plan and build. And it does the heavy work up front, grouping customer feedback into pain points, ranking them by evidence and processing large amounts of product and market data behind every recommendation.

### From customer pain point to working code

> Run `/continuum:start`, pick a customer pain point, and the agent guides you from there.

1. **Start** with `/continuum:start`. The agent picks your product and lists your open customer pain points, ranked by evidence. Pick one, two or three, type search words, or describe a pain point in your own words.
2. **Analyze** one pain point with `/continuum:analyze` and get an analysis PDF with a clear recommendation. Or **decide** between two or three pain points with `/continuum:decide` and get a decision PDF that says what to build now and in which order.
3. **Plan** with `/continuum:plan`. The agent writes `PLAN.md`. It answers open product questions from your Continuum Tracker data and asks you only when the data really doesn't know.
4. **Enhance** with `/continuum:enhance`. The agent checks the plan against your code, works in your feedback, has the plan reviewed and asks for your approval. This step is needed before building.
5. **Prototype** with `/continuum:prototype`, optional. One page with invented example data that opens with a double click, so your stakeholders see the change before anyone writes code.
6. **Build** with `/continuum:build`, optional. The agent builds the approved plan task by task in your working folder, keeps a copy of every file before it changes it and commits nothing.

After every step the agent offers the next steps as a numbered list. Each choice starts with the command that runs it, for example "1. /continuum:enhance Check and approve the plan (needed before building)". Typing the command alone starts that skill without this pain point's context, so pick the choice by its number to keep it. In Codex the commands are written `$continuum-<skill>`, in Antigravity `/continuum-<skill>`, and in Grok Build you ask for the skill by its name.

### Variations

- **Thin evidence.** When few customers back a pain point, the PDF says so and offers "Collect evidence first" with the questions to ask your customers. You can still pick "Plan anyway on thin evidence".
- **A pain point in your own words.** Describe a pain point that is not in Continuum Tracker yet. The agent analyzes it against the market, asks before it plans from market evidence only, and can save the pain point to Continuum Tracker afterwards.
- **Two or three pain points.** `/continuum:decide` compares them in one PDF, with at most one of them in your own words. When it picks one to build now, the next step offers to analyze that one in depth and plan it.
- **Analyze again.** New feedback came in? Analyze the pain point again. The new analysis goes into a new numbered folder (`-2`, `-3` and so on) and shows what changed since the last one. The earlier folder with its plan, prototype and build stays as it is.
- **A strong no.** When your stakeholders reject the whole option at the prototype, tell the agent. After you confirm, the plan is marked abandoned and nothing more is offered for it. Analyze the pain point again when you want to plan it anew.

### Feedback at every stage

- **On the plan.** Tell the agent in the chat, add lines to `FEEDBACK.md` next to the plan (one per line, starting with a dash), or edit `PLAN.md` yourself. Then run `/continuum:enhance`. The agent answers every item, checks it against your code and the evidence, and asks for your approval again.
- **On the prototype.** Tell the agent what your stakeholders say, naming the screen, for example S2. It records each remark in `prototype/FEEDBACK.md` and can change the prototype on the spot. Nothing reaches the plan until you name the lines, for example "take P3 and P7 into the plan".
- **During and after a build.** A small finishing touch, for example a button text or a color in a file the task changes, is made right away and recorded in `BUILD.md`. A bigger change goes back through `/continuum:enhance`, and the next `/continuum:build` builds only the changed and new tasks.

### What you get

The files land in `.continuum/<folder>/` inside your project folder. A build also changes your working folder.

- **The analysis PDF.** Whether to build it, and why.
- **The decision PDF.** Which pain point to build first, and in which order.
- **PLAN.md.** A plan for your team and your coding agent.
- **The prototype.** A clickable page in your app's look, with invented data.
- **The build.** The code changes, and `BUILD.md` with a record of each one.

### Predictable or one-off

Some AI results come out the same every time, others can differ from run to run. Every PDF, plan and prototype labels each of its parts, so decision makers know how much they can rely on it.

| Label | What it means |
| --- | --- |
| <img src="plugin/skills/plan/badges/predictable.svg" alt="Predictable"> | The same result on every run. |
| <img src="plugin/skills/plan/badges/one-off.svg" alt="One-off"> | A result of this run only. A new run can come out differently. |

### What it costs

Some steps use your organization's credits, the same as in the app. These are calculating existing solutions, checking market results with AI, importing customer feedback and market searches while a plan is written.

## Install

First create an API key and set two environment variables, as [Setup](#setup) describes.

### Claude Code

1. Set `CONTINUUM_API_KEY` and `CONTINUUM_BASE_URL` (`https://app.continuumtracker.com`).
2. Start Claude Code and run these two commands.
   ```text
   /plugin marketplace add development-continuumtracker/prioritization-skills-continuumtracker
   /plugin install continuum@continuumtracker
   ```
3. Restart Claude Code and run `/continuum:start`.

### Codex, Antigravity and Grok Build

First download this repository, with `git clone` or Code, Download ZIP on GitHub. Then, in each tool, add the Continuum Tracker server to its MCP config file, copy the nine folders of `plugin/skills/` side by side into its skills folder, and copy `continuum-code-scout.md` and `continuum-plan-reviewer.md` from `plugin/agents/` into an `agents/` folder next to the skills folder. Keep the folder names as they are, because the skills find each other by them. Then restart the tool.

<details>
<summary><b>Codex</b></summary>

1. Add the server to `~/.codex/config.toml`. The key stays in the environment, not in the file.
   ```toml
   [mcp_servers.continuum]
   url = "https://app.continuumtracker.com/api/mcp"
   bearer_token_env_var = "CONTINUUM_API_KEY"
   ```
2. Copy the skill folders into `~/.agents/skills/` and the two agent files into `~/.agents/agents/`.
3. Restart Codex. The skills appear under `/skills`.

</details>

<details>
<summary><b>Antigravity</b></summary>

1. Add the server to the user-level file `~/.gemini/config/mcp_config.json`. In the app, the MCP Servers section has a "Copy Config File Path" button that shows the file your version reads.
   ```json
   {
     "mcpServers": {
       "continuum": {
         "serverUrl": "https://app.continuumtracker.com/api/mcp",
         "headers": { "Authorization": "Bearer <key>" }
       }
     }
   }
   ```
   Antigravity can't read the key from the environment here, so paste your key in place of `<key>`, in this user-level file only. Never put it into a project file.
2. Keep the two environment variables of [Setup](#setup) set too. The report download needs them.
3. Copy the skill folders into `~/.gemini/config/skills/` and the two agent files into `~/.gemini/config/agents/`.
4. Restart Antigravity.

</details>

<details>
<summary><b>Grok Build</b></summary>

1. Add the server to `~/.grok/config.toml`. Grok Build reads the key from the environment, so it is not in the file.
   ```toml
   [mcp_servers.continuum]
   url = "https://app.continuumtracker.com/api/mcp"
   headers = { "Authorization" = "Bearer ${CONTINUUM_API_KEY}" }
   ```
   Edit the file rather than running `grok mcp add` in a terminal, so the key itself is never written into it.
2. Copy the skill folders into `~/.grok/skills/` and the two agent files into `~/.grok/agents/`.
3. Restart Grok Build.

</details>

## Updating

Update when this repository has a new version, or when a PDF says "This report template is older than the data. Update the Continuum skills."

- **Claude Code.** Run `/plugin marketplace update continuumtracker`, then `/plugin update continuum@continuumtracker`, and restart Claude Code.
- **Every other tool.** Download the new version of this repository, replace the old skill folders and the two agent files with the new ones, and restart the tool.
- **From the earlier plugin `continuum-tracker`.** Run `/plugin uninstall continuum-tracker@continuumtracker`, then `/plugin marketplace update continuumtracker` and `/plugin install continuum@continuumtracker`, and restart Claude Code.

## Usage

Start with `/continuum:start`, or just ask in plain words.

- *"What should I build next?"*
- *"Analyze ‹pain point› and tell me whether to build it."*
- *"Compare ‹pain point A› and ‹pain point B›."*
- *"Plan it."* / *"Check and approve the plan."* / *"Build a prototype for my stakeholders."*
- *"Which ideas did customers send about ‹topic›?"*

---

# Technical details

The rest of this page is for the person who sets the skills up.

## Setup

1. Create an API key in [the app](https://app.continuumtracker.com) under Settings, Access. The app shows it only once, so copy it right away and keep it private.
2. Set `CONTINUUM_API_KEY` to the key and `CONTINUUM_BASE_URL` to `https://app.continuumtracker.com`, the origin only, never with `/api/mcp` or a trailing slash. Both are needed in every tool, because the report download runs as a shell command.

   Save both once. These commands remember the key and the address, so every terminal and coding tool you start afterwards sees them, and you don't set them again.

   - **Windows.** In a terminal, run `setx CONTINUUM_API_KEY "<key>"` and `setx CONTINUUM_BASE_URL "https://app.continuumtracker.com"`.
   - **macOS or Linux.** Add `export CONTINUUM_API_KEY="<key>"` and `export CONTINUUM_BASE_URL="https://app.continuumtracker.com"` to your shell profile, for example `~/.zshrc` or `~/.bashrc`.

   Then open a new terminal and restart your coding tool, because a tool that is already running doesn't see the change.
3. If the key leaks, revoke it at once in Settings, Access and create a new one.

## Requirements

A Continuum Tracker account and an API key, a coding agent on your computer, `curl` for the report download (Windows 10 and 11 and macOS have it already) and Microsoft Edge, Google Chrome or Chromium to print the PDF. You don't need Node or any other program. Chat apps such as claude.ai and ChatGPT can't connect.

## The MCP server

The Continuum Tracker MCP server is remote, at `https://app.continuumtracker.com/api/mcp`, with 37 tools for the market search, your customer evidence, your products, Ideas, What features to build next and the data behind their charts. The tools read, add, edit, archive and ship. None of them deletes anything for good. The Claude Code plugin adds it from `${CONTINUUM_BASE_URL}/api/mcp` with the header `Authorization: Bearer ${CONTINUUM_API_KEY}`. You can also use it on its own, from any MCP client that connects over HTTPS with a bearer token.

## What is in this repository

```text
.
├── .claude-plugin/marketplace.json   # lets Claude Code add this repository as the plugin marketplace "continuumtracker"
├── plugin/
│   ├── .claude-plugin/plugin.json    # the plugin "continuum", version 0.5.3
│   ├── .mcp.json                     # the Continuum Tracker MCP server for Claude Code
│   ├── skills/
│   │   ├── start/SKILL.md            # start here for a report (/continuum:start)
│   │   ├── analyze/
│   │   │   ├── SKILL.md              # one pain point, analysis-<folder>.pdf
│   │   │   └── report/               # the report template, used by analyze and decide
│   │   │       ├── report.html, report.css, collect.js, report-schema.js, render.js
│   │   │       ├── fonts/            # Geist and its license
│   │   │       └── example/          # invented Example Labs data, never copied into a report
│   │   ├── decide/SKILL.md           # two or three pain points, <decision folder>.pdf
│   │   ├── plan/
│   │   │   ├── SKILL.md              # one analyzed pain point, PLAN.md (/continuum:plan)
│   │   │   ├── revise.md             # the shared rules and fixed commands of plan and enhance
│   │   │   ├── PLAN-template.md      # the form of PLAN.md
│   │   │   ├── badges/               # the Predictable and One-off labels, copied next to PLAN.md
│   │   │   └── example/              # invented Example Labs plans (approved, edited, abandoned), never copied into a plan
│   │   ├── enhance/SKILL.md          # checks, reviews and approves a plan (/continuum:enhance); uses ../plan/
│   │   ├── prototype/
│   │   │   ├── SKILL.md              # a one-off prototype of a plan for stakeholder feedback (/continuum:prototype); uses ../plan/
│   │   │   ├── prototype-template.html  # the frame of the prototype, one HTML file with no script
│   │   │   └── example/              # an invented Example Labs prototype and its feedback files, never copied into a prototype
│   │   ├── build/
│   │   │   ├── SKILL.md              # builds an approved plan in your working folder (/continuum:build); uses ../plan/
│   │   │   ├── roles.md              # the rules of the three build subagents, for a tool without subagents
│   │   │   └── example/              # an invented Example Labs BUILD.md and its badges/ copies, never copied into a build
│   │   ├── ideas/SKILL.md            # Ideas
│   │   └── opportunities/SKILL.md    # What features to build next
│   └── agents/
│       ├── continuum-code-scout.md   # reads your code for a report or a plan, and the look for a prototype, read only
│       ├── continuum-plan-reviewer.md  # reviews a plan against your code, read only
│       ├── continuum-build-architect.md  # writes the technical spec of a build, read only (Claude Code only)
│       ├── continuum-implementer.md  # writes the code of one build task, the one subagent that writes (Claude Code only)
│       └── continuum-build-reviewer.md  # reviews the changed files of a build, read only (Claude Code only)
├── assets/logo.png                   # the logo of this README
├── .gitignore
├── LICENSE, NOTICE                   # MIT, and the font license
└── README.md                         # this file
```

## Safe use

- **Approve each command yourself.** Your coding tool asks before every command of the skills. Never choose "always allow" for the shell or curl.
- **Build only in a mode that asks before every command.** In Claude Code the default mode, in Codex `workspace-write` with `on-request` approvals, in Antigravity Request Review, and in Grok Build Ask (its terminal starts in auto mode, so switch first).
- **Customer quotes pass through your coding agent's AI provider**, like any text the agent reads. If your editor indexes your project, exclude `.continuum/` from its indexing.
- **Keep plans and reports out of public repositories.** They hold customer quotes.

## Limits

One-way actions such as archiving or shipping ask you first, and nothing can be deleted for good with a key. Calls with a key have three daily limits per organization and rate limits. Every limit is in [the app](https://app.continuumtracker.com) under Settings, Access.

## License

**MIT**, see [LICENSE](LICENSE). The report font Geist comes with its own license, see [NOTICE](NOTICE).

If you build on this or fork it, please credit [Continuum Tracker](https://www.continuumtracker.com). This is a request, not a condition beyond the MIT License.

## Acknowledgments

- **Powered by** [Continuum Tracker](https://www.continuumtracker.com).
- **Built for** Claude Code, Codex, Antigravity and Grok Build.
- **Inspired by** thousands of products that nobody used, and the endless hours their creators spent building them.

<p align="center">
  <br>
  <a href="https://www.continuumtracker.com"><img src="assets/logo.png" alt="Continuum Tracker" width="300"></a>
  <br>
  <br>
</p>
