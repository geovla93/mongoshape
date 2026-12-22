# Local Markdown issue tracker

## Specs and issues

- Give each feature its own `.scratch/<feature-slug>/` directory.
- Save the spec as `spec.md` in that directory.
- Write one file per issue under `issues/`, using `NN-<slug>.md` and numbering from `01`.
- Record the current status on a `Status:` line near the top of each issue.
- Append discussion under `## Comments` at the end of the issue.

To publish, create the appropriate file and any missing directories.
To fetch a ticket, read the supplied path or find its number in the feature’s `issues/` directory.

## Wayfinding

- Keep notes, decisions so far, and open questions in `.scratch/<effort>/map.md` under `## Notes`, `## Decisions so far`, and `## Fog`.
- Put each question in a separate `issues/NN-<slug>.md` file under the effort, starting at `01`.
- Set `Type:` to `research`, `prototype`, `grilling`, or `task`.
- List dependencies near the top as `Blocked by: 01, 02`. All listed tickets must be resolved before work starts.
- Pick the lowest-numbered open, unblocked, unclaimed ticket. Save `Status: claimed` before starting work.
- Append the result under `## Answer`, set `Status: resolved`, and add a summary and link under `## Decisions so far` in `map.md`.
