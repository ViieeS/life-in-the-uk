# Life in the UK trainer — content rules

The learner trusts every word on a card and cannot tell a mnemonic from a fact. Accuracy beats memorability.

## Source of truth

The official handbook, *Life in the United Kingdom: A Guide for New Residents* (3rd edition, the currently
published update that names King Charles III). Every fact on a card — `front`, `back`, `hook`, `distractors` —
must be stated in it. Practice-test sites only show which facts get asked; they are not a source.
Never commit handbook text (Crown copyright).

For the fact-check agreed on 30 September 2026, the latest impression is unavailable. Use the supplied
TSO third edition, nineteenth impression (2019), together with TSO's published amendments as the baseline.
The user has authorised official public sources to resolve disputed facts and correct outdated information.
Record those sources in the local, uncommitted `local/FACTCHECK.md`; date or scope questions when handbook wording differs from current
facts. A verified current fact is not proof of the wording in the latest exam handbook. Do not invent new
syllabus material from practice sites or from absence in the publisher's amendment list.

## Hooks

A hook may: restate handbook facts, link to another card ("1707 Scotland → 1801 Ireland"), contrast confusables
("not X — that's Y"), or use wordplay that cannot be mistaken for a fact ("Seymour → 'see more' of her son").

A hook must never:
- expand an acronym or explain a word's origin unless it is real and in the handbook — no backronyms
  (a hook once said "PROMS = Plenty of Royal Albert Hall…"; Proms are promenade concerts);
- say "named after", "comes from", "stands for", "means" about anything the handbook doesn't say;
- add anecdotes, causes, rankings, later events, or "first / only / all / always" the handbook doesn't state;
- widen scope ("in the UK" when the handbook says "in England and Wales").

`src/data/deck.test.ts` fails on acronym expansions and origin claims that aren't on its verified list —
extend that list only after checking the claim against the handbook.

## Other fields

- `distractors` must be definitely wrong per the handbook; a distractor that is also true is the worst error.
- A `front` must have exactly one correct answer among the options.
- `status: "checked"` only after the card was compared against the handbook text (e.g. handbook chapter + deck
  piped to `codex exec -s read-only` via stdin — Codex can't read repo files in exec mode) and findings fixed.
  Under the agreed fallback above, `checked` means checked against that baseline and, where needed, official
  public sources with the scope made explicit; it does not certify comparison with the unavailable latest impression.
