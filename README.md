# Stagehand Browser Agent

A browser agent powered by [Stagehand](https://github.com/browserbase/stagehand) that specializes in DevOps workflows and web browsing automation. Built to interact with web-based dashboards, CI/CD platforms, cloud consoles, and developer tooling using natural language instructions.

## What It Does

This agent uses Stagehand's AI-native browser automation to perform complex DevOps and web tasks that would otherwise require manual intervention:

- **Cloud console navigation** — interact with AWS, GCP, Azure dashboards to retrieve status, trigger deployments, or inspect resources
- **CI/CD pipeline management** — monitor and trigger builds on GitHub Actions, GitLab CI, Jenkins, CircleCI
- **Log and metrics retrieval** — scrape logs from Datadog, Grafana, Splunk, or any web-based observability tool
- **Incident response** — navigate runbooks, check service health pages, and gather context across multiple tools
- **Repository operations** — interact with GitHub/GitLab UIs for PR reviews, issue management, and release workflows
- **General web browsing** — extract structured data, fill forms, and navigate multi-step web flows

## Tech Stack

- **[Stagehand](https://github.com/browserbase/stagehand)** — AI-first browser automation framework (built on Playwright)
- **[Browserbase](https://browserbase.com)** — cloud browser infrastructure for headless execution
- **Gemini** — LLM backbone for understanding instructions and reasoning about page state
- **Node.js / TypeScript** — runtime and type safety

## How Stagehand Works

Stagehand exposes three core primitives that this agent uses:

| Method | Purpose |
|--------|---------|
| `act(instruction)` | Perform an action on the page (click, type, scroll, etc.) |
| `extract(instruction)` | Extract structured data from the current page |
| `observe(instruction)` | Return possible actions available on the current page |

These primitives let the agent reason about live page state rather than relying on brittle CSS selectors or XPaths.

## Getting Started

### Prerequisites

- Node.js 18+
- A [Browserbase](https://browserbase.com) account and API key
- A [Google AI](https://aistudio.google.com) API key (Gemini)

### Installation

```bash
npm install
```

### Environment Variables

```env
GEMINI_API_KEY=your_gemini_api_key
BROWSERBASE_API_KEY=your_browserbase_api_key
BROWSERBASE_PROJECT_ID=your_project_id
```

### Usage

```bash
npm start
```

## Example Tasks

```
"Check the status of all failing GitHub Actions workflows in the org"
"Open the Datadog dashboard and extract the current error rate for the payments service"
"Navigate to the AWS EC2 console and list all running instances in us-east-1"
"Trigger a production deployment on the main pipeline and wait for it to complete"
"Find all open PRs tagged 'hotfix' across our GitHub repositories"
```

## Project Structure

```
.
├── src/
│   ├── agent.ts          # Main agent loop and task orchestration
│   ├── browser.ts        # Stagehand browser session management
│   ├── tools/            # DevOps-specific action modules
│   │   ├── cicd.ts       # CI/CD platform interactions
│   │   ├── cloud.ts      # Cloud console navigation
│   │   └── observability.ts  # Log/metrics retrieval
│   └── prompts/          # System prompts and task templates
├── .env.example
└── package.json
```

## License

MIT
