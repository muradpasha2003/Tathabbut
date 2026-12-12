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

## Second revision: what the first review changed

An independent review ran the first version against a set written without seeing
the rules and found 19 false positives in 52 items (14 hiding). Six defects, each
now fixed and each pinned by a test:

1. **Substring matching.** The sexual anchors had no word boundary, so the
   pleasure root matched inside "enjoyable" and the sex root inside
   "nationality". Every anchor is now a whole-word match with an optional
   definite article (`word()` in `vulgarity-axis.ts`), and the negative set
   contains both words.
2. **Bare bedroom mentions.** A bedroom or blanket mention fired on its own.
   It now needs a joking marker and stays contextual, so it can only surface for
   review.
3. **A common word as a sarcasm cue.** The cue meaning "seriously" was enough to
   hide sincere praise. A praise formula now needs both a comic marker and a
   negative contrast word; the cue alone is gone.
4. **Dead patterns.** Two formulas were written in raw spelling while
   `normalizeForRules` strips tanwin and folds alef-maqsura, so they could never
   match. Every pattern is now written in normalized spelling, and each rule has
   a designated sentence that fails the suite when that rule is removed.
5. **Tests that did not guard behaviour.** Disabling any single rule used to
   leave every test green, and recall counted a review as a hit. Recall now
   reports hits and review-only hits separately, and the per-rule test removes
   one rule at a time.
6. **A crash on non-string input.** `classifyAxis` now returns an empty result
   for anything that is not a non-empty string.

Two decisions came out of the same review:

- **HIDE is opt-in.** `hideEnabled` defaults to false, so the axis can only
  surface items for review until it has been run on real threads. Hiding needs
  an explicit settings change.
- **Arabizi is not covered in v1.** There are no Latin-script patterns, so
  Arabizi recall is zero. That is a product decision recorded here and pinned by
  a test, not an oversight.

The measured result of this revision is reported by
`extension/src/vulgarity-axis.test.ts`: zero false positives on the look-alike
set, on a 61-sentence ordinary-text regression set, and on the pre-existing
243-sentence benign corpus, at the cost of lower recall, with most of what it
does catch surfacing as review rather than as a hide.

## Third revision: the maintainer's lexicon replaces invented rules

The maintainer supplied the actual lexicon for this axis. It is his product and he
is a native speaker, so his terms replace the invented lists. His framing also
changes the decision shape: a comment is flagged because a lexicon entry is
present in the right context, not because several words add up.

- `extension/src/vulgarity-lexicon.json` is the editable data file: one entry per
  term, with its variants, whether it is standalone or needs a target, which axis
  it belongs to, and the frames where it is ordinary vocabulary. Terms are not
  spelled out in this document; the data file is the source of truth.
- `repeat` entries cover a character repeated any number of times, so the laughter
  family needs one entry instead of an enumeration of spellings, and it is read
  from the raw text because normalization collapses runs.
- `needs-target` entries fire only with a second-person or vocative cue, which is
  how the loanword with an innocent reading stays clean.
- `exemptIn` frames (clinical, religious, brand) suppress a word that is ordinary
  vocabulary there, for example a body term in a medical sentence.
- The tone-based rules from the previous revision (sarcasm formulas, work-from-home
  mockery) are removed. They were invented, and they are not what the maintainer
  asked for; `eval/vulgarity-axis-v1.json` stays in the repo as a coverage
  statement showing that the lexicon reaches 0 of those 26 tone-based items.

Measured with the lexicon in place: 0 false positives on the 61 ordinary
sentences, 0 on the independent 243-sentence benign corpus, 0 on the 30
look-alikes, every per-entry positive firing, and one documented known
limitation, genuine laughter at something funny using the same laughter form.
