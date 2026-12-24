# Faithful

Does the Lean say what the mathematics says? Faithful puts an informal statement and proof next to their Lean formalization, so a person can judge whether the two match. In category theory a *faithful* functor keeps distinct arrows distinct; a formalization should do the same for the argument.

Each pair has four views:

- **Statement**: the informal claim beside the Lean statement. Same, different, or can't tell?
- **Proof route**: the informal proof one step at a time, with the Lean declarations that carry each step.
- **Blueprint**: the dependency graph of the text beside that of the Lean, and where they differ.
- **Practice**: match steps to Lean yourself, then check against the key.

## Your own pairs

**Add a pair** takes an informal statement and proof and a Lean file. The Lean statement is read from the main theorem, with the definitions it mentions; you can write it yourself instead. The app reads Lean as text and **never runs it**, so check your file with Lean first.

A new pair has no drafts. In Proof route you link steps to declarations and mark which steps rely on which. Those links become the Practice key, and the dependencies become the text graph in Blueprint.

Pairs and reviews are kept in the browser (`localStorage`), with no account or server. **Cases → Export** writes them to one file that anyone can import. Import also reads the export of Proofscape's Review tab.

## Development

```bash
npm install
npm run dev      # http://localhost:5174
npm test
npm run build
```

`public/data/pairs.json` holds the 28 built-in pairs. They are authored and checked in [Proofscape](https://github.com/dsleo/proofscape); do not edit the file by hand. To refresh it from a checkout next to this one, run `npm run sync:proofscape`.

`public/data/large-stepsizes.json` holds the results behind the page `?case=large-stepsizes`, on the formalization of [Large Stepsizes Accelerate Gradient Descent for Regularized Logistic Regression](https://arxiv.org/abs/2506.02336). The informal text is in `scripts/large_stepsizes.mjs` and the Lean comes from that project; after a change to either, run `npm run sync:large-stepsizes`.

Every push to `main` runs the tests and the build. It also deploys the site under `/faithful/` once GitHub Pages is turned on for the repository with GitHub Actions as its source. Pages needs a public repository or a paid GitHub plan, and the site can be public even when the repository is not.

`public/data/mathlib-docs.json` contains Mathlib docstrings and signatures, and some built-in proofs are ports from Mathlib (Apache 2.0, `MATHLIB-LICENSE.txt`). The fonts are Computer Modern Unicode (`CMU-FONT-LICENSE-OFL.txt`).
