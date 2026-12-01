# Claude Code in NatureCare

Read `AGENTS.md` first. It applies to Claude as much as to any other agent.

**Language (owner's standing rule):** always write to the owner in Arabic: every reply, report, summary and question,
including progress notes. Code, commit messages and English-language docs stay as they are.

For any work that changes how something looks, moves or is interacted with (marketer app, captain app, console):

1. Use the project skill `ui-ux-pro-max` (`.claude/skills/ui-ux-pro-max`). Query it for the topic and the stack
   (`--stack react-native` for the apps), and run its pre-delivery checklist (`references/pro-rules.md`) before
   handing over. Keep NatureCare's own palette and fonts; do not adopt the skill's default colours.
   The Uizze `ui-design` skill (`.agents/skills/ui-design`, linked from `.claude/skills/ui-design`) complements it for
   composition, state design, motion and critique. `ui-ux-pro-max` and the references below stay binding; Uizze's paid
   reference search is optional and must never receive project data. Its MCP server is declared in `.mcp.json` without
   credentials: in cloud sessions the environment's network secret for `uizze.com` supplies the token. Never put the
   token in the repository, a header in `.mcp.json`, or logs.
   Emil Kowalski's design-engineering skills (`.claude/skills/emil-design-eng`, `animate-expo`, `choreograph`,
   `review-animations`, `animation-performance` and the rest of that set, MIT) guide motion and interaction craft:
   `animate-expo` for the React Native apps, `review-animations` before handing over motion work. Where they disagree
   with NatureCare's references below, the references win.
2. Follow the owner's binding design references: `docs/naturecare-apps-design-reference.ar.md`,
   `docs/naturecare-development-plan.ar.md` (section 8 has the motion specs), and the adoption status and component
   specs in `docs/ui-ux-reference-adoption.ar.md`.
3. Watch any reference video the owner sends with `python3 scripts/watch-video.py <url> --out <scratch dir>`.
4. The current plan of work is `docs/master-work-plan.ar.md`.
