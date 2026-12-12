# Second detection axis: what the current layer scores, and what it does not

This note defines the new axis against the engine as it exists, so the new signal
is measured rather than guessed. It describes `extension/src/policy.ts` plus the
rule files it imports, at the commit that adds this document.

## What the current layer scores

Four labels: `harassment`, `hate`, `threats`, `spam`. Every decision comes from a
local regex rule set; there is no model, no embedding and no context window.

- **Scores are routing values, not probabilities.** A matched rule routes to
  `0.93` (threats, hate, and a closed set of severe harassment rule ids), `0.86`
  (any other high-specificity match) or `0.70` (rules marked contextual).
- **Decision.** `decidePolicy` hides at or above the threshold (`0.85` by
  default) when at least one high-specificity match exists, abstains to `REVIEW`
  when the only evidence is contextual, and allows below the threshold. A
  per-category enable list gates which labels count at all.
- **Personal abuse needs a target.** Insults fire on a vocative (`يا غبي`), a
  second-person subject (`انت/انتي/انتوا/انتم` + predicate) or a third-person
  subject (`هو/هي` + predicate), with an explicit negation guard. Severe
  standalone profanity and sexual/familial slurs fire without a target.
- **Reported speech is excised, not ignored.** A reporting cue (`قال لي`,
  `he said`, `منشور مكتوب فيه`) governs a span that is removed before matching,
  so quoted abuse is not attributed to the author.
- **Normalization** (`normalizeForRules`): NFKC, diacritics and tatweel removed,
  zero-width and bidi controls removed, typographic apostrophes unified, alef
  and alef-maqsura unified, 3+ repeated letters collapsed, dot/symbol
  obfuscation inside Arabic words removed, 4000-character cap.

## What it does not score

The engine is blind to everything below by design, not by accident:

1. **Vulgarity without a target.** Sexual jokes, innuendo and crude framing that
   name no person match nothing, because every harassment rule except the
   standalone-slur set requires a target.
2. **Sexual vocabulary as such.** `جنس`, `شهوة`, `متعة`, bedroom references and
   the like are not in the lexicon at all. Adding them to `harassment` would
   block clinical, religious and educational text, which is exactly what the
   contextual-rule mechanism exists to avoid.
3. **Mockery as a tone.** Sarcasm, belittling praise, laughter chains aimed at a
   person and dismissal are not modelled. A handful of fixed mockery phrases
   exist in `harassment` (`عبقري زمانك`, `يا سلام على الفهم`, `كلامك يضحك`), but
   they are a closed list, and `harassment.ambiguous-mockery` is marked
   contextual, so it abstains to `REVIEW` unless an explicit addressee is found.
4. **Mocking someone's livelihood or situation** ("شغال من البيت" jokes) has no
   rule at all.
5. **Group-level vulgarity** that is not a dehumanizing hate framing is invisible.
6. **Anything requiring meaning.** No negation beyond the listed forms, no
   irony detection, no topic modelling, no cross-sentence context.

## Consequence

A thread of crude jokes, innuendo, laughter chains, sarcasm at the poster and a
work-from-home jab is scored `ALLOW`, correctly under the current label set:
none of it is a targeted insult, a threat, hate speech or spam. Widening
`harassment` to cover it would spend the abuse precision budget on a different
phenomenon.

## Shape of the new axis

A separate signal with its own labels (`vulgar`, `mockery`), its own per-label
thresholds and its own enable switch, so that:

- abuse behaviour and its `0.85` threshold are untouched;
- a comment can be `vulgar`, `mockery`, both or neither;
- the user sets each axis independently;
- contextual evidence abstains to `REVIEW` exactly as the abuse layer does.

The measured cost of the axis is its false-positive rate on look-alikes, which is
reported by `extension/src/vulgarity-axis.test.ts`.
