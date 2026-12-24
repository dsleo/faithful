#!/usr/bin/env node
// Build public/data/large-stepsizes.json: the page on "Large Stepsizes Accelerate Gradient Descent for Regularized
// Logistic Regression", from the words below and the Lean sources of its formalization.
//   npm run sync:large-stepsizes [path to the formalization, default ../formalpierre]
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { hashText } from '../src/hash.ts'
import { parseLean } from '../src/leanOutline.ts'
import { splitSteps } from '../src/proofSteps.ts'

const here = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const from = path.resolve(process.argv[2] ?? path.join(here, '../formalpierre'))
const read = name => fs.readFileSync(path.join(from, name), 'utf8')
const T = (s, ...v) => String.raw(s, ...v).replaceAll('\\`', '`')

const data = T`Data $(x_i,y_i)_{i\le n}$ have $\|x_i\|\le1$, $y_i=\pm1$ and margin $\gamma\in(0,1]$: some unit vector $w^*$ satisfies $y_ix_i^\top w^*\ge\gamma$ for all $i$. `
const risk = T`Let $L(w)=\frac1n\sum_i\ln(1+e^{-y_ix_i^\top w})$ and $\tilde L(w)=L(w)+\frac\lambda2\|w\|^2$, with minimizer $w_\lambda$. `
const gd = T`Gradient descent (GD) is $w_{t+1}=w_t-\eta\nabla\tilde L(w_t)$. `
const setting = data + risk + gd
const G = T`G(w)=\frac1n\sum_i\frac1{1+e^{y_ix_i^\top w}}`

// A step is [text, declarations that carry it, numbers of the steps it relies on, note]. One sentence per step.
const results = [
  {
    id: 'minimizer', label: 'Section 2', title: 'The minimizer exists and is unique', def: 'ExistsUniqueMinimizer', theorem: 'existsUniqueMinimizer', files: ['Basic', 'EoS'],
    summary: T`For $\lambda>0$ the regularized risk has exactly one minimizer $w_\lambda$.`,
    statement: risk + T`For every $\lambda>0$, $\tilde L$ has a unique minimizer $w_\lambda$.`,
    reading: T`For any real Hilbert space, any finite dataset (no separability needed, and $n=0$ allowed) and any $\lambda>0$, there is exactly one $w$ at which $\tilde L$ attains its minimum over the whole space.`,
    steps: [
      [T`The logistic loss lies above its tangents, so the empirical risk $L$ is convex.`, ['logisticLoss_tangent', 'empRisk_convex'], [], 'Convexity is stated as the tangent inequality.'],
      [T`Subtracting $\frac\lambda2\|w\|^2$ from $\tilde L$ leaves the convex function $L$, so $\tilde L$ is strongly convex with modulus $\lambda$.`, ['strongConvexOn_regRisk'], [1], ''],
      [T`A continuous strongly convex function on a Hilbert space has exactly one minimizer, which applies to $\tilde L$.`, ['existsUniqueMinimizer'], [2], 'The general fact is a library theorem.'],
    ],
  },
  {
    id: 'lemma-1', label: 'Lemma 1', title: 'Bounds at the edge of stability', def: 'Lemma1', theorem: 'lemma1', files: ['Basic', 'EoS'],
    summary: T`Even while the risk oscillates, its running average and the size of the iterates stay controlled.`,
    statement: setting + T`Assume $\eta\lambda\le\frac12$ and $w_0=0$, and put $m_t=\gamma^2\min\{\eta t,1/\lambda\}$. Then for every $t$ \[\frac1t\sum_{k<t}L(w_k)\le10\,\frac{\eta^2+\ln^2(e+m_t)}{m_t},\qquad\|w_t\|\le4\,\frac{\eta+\ln(e+m_t)}{\gamma}.\]`,
    reading: T`For separable data with $n\ge1$, $\lambda>0$, $\eta>0$ and $\eta\lambda\le\frac12$, GD from $0$ satisfies both bounds, with the constants $10$ and $4$, at every step $t\ge1$.`,
    steps: [
      [T`Put $${G}$, so that $\gamma G(w)\le\langle-\nabla L(w),w^*\rangle$, $\|\nabla L(w)\|\le G(w)$ and $G\le1$.`, ['gradPot', 'BoundedSeparable.gradPot_le_inner', 'BoundedSeparable.norm_gradEmp_le', 'gradPot_le_one'], [], 'Lemma 4 of the paper.'],
      [T`Compare the iterates with $u=(c+\eta/\gamma)w^*$: expanding $\|w_{t+1}-u\|^2$ and using convexity at $cw^*$, the part $\frac\eta\gamma w^*$ of $u$ absorbs the term $\eta^2\|\nabla L(w_t)\|^2$.`, ['norm_step_sub_sq', 'BoundedSeparable.norm_gd_sub_sq_le'], [1], 'Lemma 7. Lean keeps an invariant by induction instead of a geometric sum.'],
      [T`Taking $c=\ln(e+m_t)/\gamma$ in that comparison gives the bound on $\|w_t\|$.`, ['BoundedSeparable.norm_gd_le'], [2], 'Lemma 8.'],
      [T`Summing the same expansion over the steps, with one more multiple of $w^*$ in the comparator, bounds $\sum_{k<t}L(w_k)$ and $\sum_{k<t}G(w_k)$ together.`, ['BoundedSeparable.split_sum'], [1], 'Lemma 6.'],
      [T`Insert the bound on the iterates in the regularization term and divide by $\eta t$ to get the bound on the average risk.`, ['min_facts', 'lemma1'], [3, 4], 'Lemma 10.'],
    ],
  },
  {
    id: 'theorem-1', label: 'Theorem 1', title: 'Convergence under small regularization', def: 'Theorem1', theorem: 'theorem1', files: ['Basic', 'EoS', 'Upper', 'SmallReg'],
    summary: T`With $\lambda\lesssim\gamma^2/(n\ln n)$, stepsizes up to order $1/\sqrt\lambda$ reach a stable phase and then converge linearly.`,
    statement: setting + T`Take $w_0=0$. There are constants $C_1,C_2,C_3>1$ such that for $n\ge2$, $\lambda\le\frac{\gamma^2}{C_1n\ln n}$ and $\eta\le\min\{\frac{\gamma}{\sqrt{C_1\lambda}},\frac{\gamma^2}{C_1n\lambda}\}$, with \[\tau=\frac{C_2}{\gamma^2}\max\Big\{\eta,n,\frac{n\ln n}\eta\Big\},\] $\tilde L(w_t)$ decreases monotonically for $t\ge\tau$, and for all $t\ge\tau$ \[\tilde L(w_t)-\min\tilde L\le C_3e^{-\lambda\eta(t-\tau)},\quad\|w_t-w_\lambda\|\le C_3\frac{\eta+\ln(\gamma^2/\lambda)}\gamma e^{-\lambda\eta(t-\tau)/2}.\]`,
    reading: T`There are three constants above $1$, chosen before the Hilbert space, the data, $\lambda$ and $\eta$, for which the claim holds whenever $\lambda,\eta>0$. “Monotonically” means nonincreasing. Since $\tau$ is a real number, the claims are about all integers $t\ge\tau$. The value $\min\tilde L$ is written as $\tilde L$ at a minimizer.`,
    steps: [
      [T`By the bounds of Lemma 1, $\gamma\|w_t\|\le4(\eta+\ln(e+\gamma^2/\lambda))$ at every step, so each GD step moves the margins by a bounded amount.`, ['BoundedSeparable.norm_gd_le\'', 'small_params'], [], ''],
      [T`The average of $${G}$ over the first $t$ iterates is at most of order $(\eta+\ln(e+\gamma^2\eta t))/(\gamma^2\min\{\eta t,1/\lambda\})$.`, ['BoundedSeparable.avg_gradPot_le'], [1], 'Lemma 9.'],
      [T`For $t\ge\tau$ this average is below half of $\theta=\min\{\frac1{2e^2\eta},\frac{\ln2}n\}$, so some earlier iterate has small $G$, classifies every point correctly, and hence has $L\le2G\le\theta$.`, ['phase_bound', 'exists_le_of_avg_le', 'margin_nonneg_of_gradPot', 'empRisk_le_two_gradPot'], [2], 'Lemma 14.'],
      [T`Once $L(w_s)\le\theta$ it stays so: either the gradient of $L$ dominates the regularizer and $L$ decreases, or it does not and $L$ is then far below $\theta$.`, ['BoundedSeparable.empRisk_step', 'BoundedSeparable.empRisk_step_mul_le', 'threshold_bound'], [1], 'Lemma 13.'],
      [T`Where $G(w_t)\le\frac1{2e^2\eta}$, the curvature along the step is at most $1/\eta$, so $\tilde L$ decreases and its gap to the minimum contracts by the factor $1-\eta\lambda$.`, ['BoundedSeparable.gradPot_segment', 'BoundedSeparable.descent', 'BoundedSeparable.contraction'], [], 'Lemmas 11 and 12.'],
      [T`Iterating the contraction from step $\tau$ on gives monotonicity and both exponential rates.`, ['BoundedSeparable.rates', 'theorem1With', 'theorem1'], [3, 4, 5], T`Lean finds $C_1=C_2=20^4$ and $C_3=20$.`],
    ],
  },
  {
    id: 'corollary-2', label: 'Corollary 2', title: 'Step complexity under small regularization', def: 'Corollary2', theorem: 'corollary2', files: ['Basic', 'Complexity'],
    summary: T`The largest stepsize of Theorem 1 needs about $\ln(1/\varepsilon)/\sqrt\lambda$ steps.`,
    statement: T`In the setting of Theorem 1, take the largest allowed stepsize $\eta=\min\{\frac\gamma{\sqrt{C_1\lambda}},\frac{\gamma^2}{C_1n\lambda}\}$. Then $\tilde L(w_t)-\min\tilde L\le\varepsilon$ for \[t\le C_4\max\Big\{\frac1{\gamma\sqrt\lambda},\frac n{\gamma^2}\Big\}\ln(1/\varepsilon),\] where $C_4>1$ is a constant.`,
    reading: T`Take any constants for which Theorem 1 holds. Then there is a $C_4>1$, independent of the data, such that with the largest stepsize: if $\varepsilon<1$, some step $t$ within the stated number has error at most $\varepsilon$; if $\varepsilon\le\frac12$, every step $t$ from that number on has error at most $\varepsilon$.`,
    gap: { relation: 'different', note: T`The paper says the error is at most $\varepsilon$ “for $t\le\dots$”. As $\varepsilon\to1$ the bound tends to $0$, so it cannot mean all later steps: the risk may rise at first. Lean proves two precise versions: some step within the bound for $\varepsilon<1$, and every later step for $\varepsilon\le1/2$. The closing remark about $\lambda\lesssim\gamma^2/n^2$ is not stated separately.` },
    steps: [
      [T`With the largest stepsize, $\frac1{\lambda\eta}$ and $\tau$ are both at most a constant times $T=\max\{\frac1{\gamma\sqrt\lambda},\frac n{\gamma^2}\}$.`, ['corollary2'], [], 'Computed inside the main theorem.'],
      [T`At $w_0=0$ the gap $\tilde L(w_0)-\min\tilde L$ is at most $\ln2$, which covers the values of $\varepsilon$ near $1$.`, ['gap_zero_le'], [], 'Needed only because Lean treats every $\\varepsilon<1$.'],
      [T`Solving $C_3e^{-\lambda\eta(t-\tau)}\le\varepsilon$ for $t$ gives a number of steps of order $T\ln(1/\varepsilon)$.`, ['complexity'], [1, 2], 'The arithmetic is shared with Corollary 5.'],
    ],
  },
  {
    id: 'theorem-3', label: 'Theorem 3', title: 'A lower bound for monotone GD', def: 'Theorem3', also: 'Theorem3SmallError', theorem: 'theorem3', files: ['Basic', 'EoS', 'Upper', 'Lower'],
    summary: T`On a dataset of two points, GD whose risk never increases needs about $1/\lambda$ steps, up to logarithms.`,
    statement: risk + gd + T`Take $w_0=0$ and the data $x_1=(\gamma,0.9)$, $x_2=(\gamma,-0.5)$, $y_1=y_2=1$ with $0<\gamma<0.1$. There are $C_1,C_2,C_3>1$ depending only on $\gamma$ such that, for every $\lambda<1/C_1$ and $\varepsilon<C_2\lambda\ln^2(1/\lambda)$, if $\eta$ makes $\tilde L(w_t)$ nonincreasing, then \[\tilde L(w_t)-\min\tilde L\le\varepsilon\quad\Rightarrow\quad t\ge\frac{\ln(1/\varepsilon)}{C_3\lambda\ln^2(1/\lambda)}.\]`,
    reading: T`Two statements. The first covers the paper's range of $\varepsilon$, with the numerator $1+\ln(C_2\lambda\ln^2(1/\lambda)/\varepsilon)$ in place of $\ln(1/\varepsilon)$. The second has the paper's numerator $\ln(1/\varepsilon)$, for $\varepsilon\le\lambda^2$ only. In both, $\lambda$, $\varepsilon$ and $\eta$ are positive and the constants depend on $\gamma$ alone.`,
    gap: { relation: 'lean-weaker', note: T`Write $a=\lambda\ln^2(1/\lambda)$. By the paper's own Lemma 18, GD reaches error $a$ within order $1/a$ steps, while the printed bound at $\varepsilon=a$ asks for about $\ln(1/\lambda)/a$. So \`Theorem3\` replaces $\ln(1/\varepsilon)$ by $1+\ln(C_2a/\varepsilon)$, which is what the paper's proof supports, and \`Theorem3SmallError\` keeps the printed bound for $\varepsilon\le\lambda^2$. This reason is a pen-and-paper argument: Lean has not refuted the printed form.` },
    steps: [
      [T`If the first step does not increase $\tilde L$, then $\eta\le40$, because a longer step would push $x_2$ far to the wrong side.`, ['eta_le_of_antitone'], [], T`Lemma 17, with $40$ where the paper has $20$. The only step that uses this dataset.`],
      [T`The minimum of $\tilde L$ is at most of order $a=\lambda\ln^2(1/\lambda)$.`, ['BoundedSeparable.min_le'], [], ''],
      [T`A gradient that is large compared with the gap $g_t=\tilde L(w_t)-\min\tilde L$ would allow a decrease below the minimum, so $\|\nabla\tilde L(w_t)\|^2$ is bounded in terms of $g_t$ and $a$.`, ['BoundedSeparable.grad_sq_le', 'BoundedSeparable.empRisk_add_ge'], [2], ''],
      [T`Hence one step loses at most a small fraction of the gap, $g_{t+1}\ge g_t(1-D(g_t+a))$, and so $1+a/g_{t+1}\le(1+a/g_t)e^{2Da}$.`, ['recursion_step'], [3], 'This recursion replaces the two-sided rate of the paper.'],
      [T`Iterating, $\ln(1+a/g_t)$ grows at most linearly in $t$ with slope of order $a$.`, ['BoundedSeparable.gap_lower'], [1, 4], ''],
      [T`For $g_t\le\varepsilon$ this forces $t$ to be at least of order $(1+\ln(C_2a/\varepsilon))/a$.`, ['lam_log_sq_le', 'theorem3'], [5], T`For $\varepsilon\le\lambda^2$ the printed bound follows, in \`theorem3SmallError\`.`],
    ],
  },
  {
    id: 'theorem-4', label: 'Theorem 4', title: 'Convergence under general regularization', def: 'Theorem4', theorem: 'theorem4', files: ['Basic', 'EoS', 'Upper'],
    summary: T`For $\lambda\lesssim\gamma^2$, whatever $n$, stepsizes up to order $\lambda^{-1/3}$ still work.`,
    statement: setting + T`Take $w_0=0$. There are constants $C_1,C_2,C_3>1$ such that for $\lambda\le\frac{\gamma^2}{C_1}$ and $\eta\le(\frac{\gamma^2}{C_1\lambda})^{1/3}$, GD is in the stable phase from $\tau=C_2\max\{1,\eta^2\}/\gamma^2$ on, and for all $t\ge\tau$ \[\tilde L(w_t)-\min\tilde L\le\frac{C_3}\eta e^{-\lambda\eta(t-\tau)},\quad\|w_t-w_\lambda\|\le C_3\frac{\eta+\ln(\gamma^2/\lambda)}\gamma e^{-\lambda\eta(t-\tau)/2}.\]`,
    reading: T`There are three constants above $1$, chosen before the Hilbert space, the data, $\lambda$ and $\eta$, for which the claim holds for all $n\ge1$ and $\lambda,\eta>0$. “In the stable phase” is spelled out as: $\tilde L(w_t)$ is nonincreasing over all integers $t\ge\tau$.`,
    steps: [
      [T`By Lemma 1 the average risk over the first $t$ iterates is of order $(\eta^2+\ln^2(e+m_t))/m_t$ with $m_t=\gamma^2\min\{\eta t,1/\lambda\}$.`, ['lemma1'], [], ''],
      [T`For $t\ge\tau$ this is at most $\frac1{4e^2\eta}$, so some earlier iterate $w_s$ has $L(w_s)\le\frac1{4e^2\eta}$.`, ['log_exp_add_pow_le', 'exists_le_of_avg_le'], [1], ''],
      [T`The iterates are bounded, so $\frac\lambda2\|w_t\|^2\le\frac1{4e^2\eta}$ and $\tilde L(w_s)\le\frac1{2e^2\eta}$.`, ['BoundedSeparable.norm_gd_le\''], [2], ''],
      [T`Below that level a step cannot increase $\tilde L$, so $\tilde L(w_t)\le\frac1{2e^2\eta}$ for every $t\ge s$.`, ['BoundedSeparable.descent'], [3], 'Lemma 12, first claim.'],
      [T`The contraction by $1-\eta\lambda$ per step then gives both rates.`, ['BoundedSeparable.contraction', 'BoundedSeparable.rates', 'theorem4With', 'theorem4'], [4], T`Lean finds $C_1=4000^3$, $C_2=11000^2$ and $C_3=20$.`],
    ],
  },
  {
    id: 'corollary-5', label: 'Corollary 5', title: 'Step complexity under general regularization', def: 'Corollary5', theorem: 'corollary5', files: ['Basic', 'Complexity'],
    summary: T`The largest stepsize of Theorem 4 needs about $\ln(1/\varepsilon)/\lambda^{2/3}$ steps.`,
    statement: T`In the setting of Theorem 4, take the largest allowed stepsize $\eta=(\frac{\gamma^2}{C_1\lambda})^{1/3}$. Then $\tilde L(w_t)-\min\tilde L\le\varepsilon$ for \[t\le C_3\frac{\ln(1/\varepsilon)}{(\gamma\lambda)^{2/3}},\] where $C_3>1$ is a constant.`,
    reading: T`Take any constants for which Theorem 4 holds. Then there is a $C_4>1$ (called $C_3$ in the paper), independent of the data, such that with the largest stepsize: if $\varepsilon<1$, some step $t$ within the stated number has error at most $\varepsilon$; if $\varepsilon\le\frac12$, every step $t$ from that number on has error at most $\varepsilon$.`,
    gap: { relation: 'different', note: T`As in Corollary 2, “for $t\le\dots$” is replaced by two precise versions: some step within the bound for $\varepsilon<1$, and every later step for $\varepsilon\le1/2$.` },
    steps: [
      [T`With the largest stepsize, $\eta^3C_1\lambda=\gamma^2$ and $\eta\ge1$, so $\frac1{\lambda\eta}$ and $\tau$ are both at most a constant times $(\gamma\lambda)^{-2/3}$.`, ['corollary5'], [], 'Computed inside the main theorem.'],
      [T`At $w_0=0$ the gap $\tilde L(w_0)-\min\tilde L$ is at most $\ln2$, which covers the values of $\varepsilon$ near $1$.`, ['gap_zero_le'], [], ''],
      [T`Solving $C_3e^{-\lambda\eta(t-\tau)}\le\varepsilon$ for $t$ gives the stated number of steps.`, ['complexity'], [1, 2], 'The arithmetic is shared with Corollary 2.'],
    ],
  },
  {
    id: 'proposition-6', label: 'Proposition 6', title: 'A population risk bound', def: 'Proposition6', theorem: 'proposition6', files: ['Basic', 'PACBayes', 'FastRate'],
    summary: T`Small empirical risk and moderate norm give small population risk, at the fast rate $1/n$.`,
    statement: T`Let $(x_i,y_i)_{i\le n}$ be independent copies of $(x,y)$ with $y=\pm1$, $\|x\|\le1$ and $yx^\top w^*\ge\gamma>0$ almost surely, for a unit vector $w^*$. Write $L(w)=\frac1n\sum_i\ln(1+e^{-y_ix_i^\top w})$ and $R(w)=\mathbb E\ln(1+e^{-yx^\top w})$. Then for every $\hat w$, with probability at least $1-\delta$, \[R(\hat w)\le C\Big(L(\hat w)+\frac{\max\{1,\|\hat w\|^2\}(\ln^3n+\ln(1/\delta))}n\Big),\] where $C>1$ is a constant.`,
    reading: T`There is a constant $C>1$, chosen before everything else, such that for every separable Hilbert space, every such distribution, $n\ge2$ and $0<\delta<1$: outside an event of probability at most $\delta$, the bound holds for all $w$ at once.`,
    gap: { relation: 'different', note: T`The paper puts “for every $\hat w$” before “with probability at least $1-\delta$”, then applies the bound to a $\hat w$ computed from the sample. That use needs one event that works for every $w$, so Lean proves this stronger form. Lean also assumes $n\ge2$, $\delta<1$ and a separable Hilbert space.` },
    routeNote: T`This is not the paper's proof. The paper applies a theorem of Srebro, Sridharan and Tewari on smooth losses; here a PAC-Bayes argument proves the bound with no outside result, and needs only $\ln^2n$. The paper's route is formalized too, with that theorem as a hypothesis, but is not shown here.`,
    steps: [
      [T`Replace the logistic loss by the sigmoid $\sigma(z)=1/(1+e^z)$, which lies in $(0,1)$.`, ['sg', 'sgLoss', 'sg_le_one'], [], ''],
      [T`Averaging $\sigma(yx^\top w+a)$ over a Gaussian $N(w,I)$ of predictors changes it by at most a constant factor.`, ['stdGaussian_sg', 'posterior_emp', 'posterior_pop'], [1], ''],
      [T`In finite dimension, PAC-Bayes with prior $N(0,I)$ and posteriors $N(w,I)$, whose relative entropy is $\|w\|^2/2$, bounds $\mathbb E\sigma$ by a constant times its empirical mean plus $O((\|w\|^2+\ln(1/\delta))/n)$, for all $w$ at once.`, ['gaussian_pac', 'lintegral_pacExp_le_one', 'measure_bad_finite'], [2], ''],
      [T`Finite-dimensional subspaces exhaust a separable Hilbert space, so the same bound holds there.`, ['measure_bad_le'], [3], 'The factor is $24$ and the error term is $(4\\|w\\|^2+8\\ln(1/\\delta))/n$.'],
      [T`The logistic loss is at most $4\sigma$ plus a weighted sum of shifted sigmoids at the scales $2^j$, and the converse holds up to an exponentially small error.`, ['logisticLoss_le_dyadic', 'dyadic_le_logisticLoss'], [1], 'The scales control the part of the loss that grows linearly.'],
      [T`Use the sigmoid bound with the shifts $0$ and $2\ln n$ and add up the scales to get the bound for the logistic loss.`, ['fast_arith', 'proposition6'], [4, 5], 'Lean finds $C=2000$.'],
    ],
  },
  {
    id: 'theorem-7', label: 'Theorem 7', title: 'The critical stepsize', def: 'Theorem7', theorem: 'theorem7', files: ['Basic', 'EoS', 'Upper', 'Lower', 'OneDim', 'NullPreimage', 'SmallReg', 'Critical'],
    summary: T`Around $\eta_{\rm crit}=1/(\lambda\ln(1/\lambda))$, GD passes from local convergence to divergence from almost every start.`,
    statement: setting + T`Suppose the space is finite-dimensional and the support vectors with nonzero dual variables have the same rank as the whole dataset. Let $\eta_{\rm crit}=1/(\lambda\ln(1/\lambda))$. There are $C_1,C_2>1$ depending only on the dataset such that for every $\lambda\le1/C_1$: (i) if $\eta\le\eta_{\rm crit}/C_2$, there is $r>0$ such that $\tilde L(w_t)\to\min\tilde L$ whenever $\|w_0-w_\lambda\|<r$; (ii) if $\eta\ge C_2\eta_{\rm crit}$, there is $\varepsilon>0$ such that, for almost every $w_0$, $\tilde L(w_t)-\min\tilde L>\varepsilon$ for infinitely many $t$.`,
    reading: T`The constants come after the data and before $\lambda$. One radius $r$ serves all small stepsizes, and one $\varepsilon$ serves all large ones, a point the paper leaves open. “Almost every” refers to Lebesgue measure. The condition on support vectors asks that, for some solution of the dual margin problem, the vectors with nonzero dual variable span the same subspace as all the data; since one span contains the other, this is the same as equal rank.`,
    routeNote: T`Two parts differ from the paper. The curvature at $w_\lambda$ comes from the optimality conditions of the margin problem instead of an asymptotic expansion. For the null sets, the paper says that the zeros of a nonzero analytic function on $\R^d$ do not accumulate, which fails for $d\ge2$ (take a coordinate function); Lean uses analyticity along parallel lines, then Fubini. The theorem is unaffected.`,
    steps: [
      [T`The gradient vanishes at $w_\lambda$, and $\|w_\lambda\|$ is of order $\ln(1/\lambda)$.`, ['BoundedSeparable.grad_min', 'BoundedSeparable.norm_min_le'], [], ''],
      [T`So $${G}$ is of order $\lambda\ln(1/\lambda)$ on the unit ball around $w_\lambda$, and for $\eta\le\eta_{\rm crit}/C_2$ every step there contracts the distance to $w_\lambda$, which proves (i).`, ['BoundedSeparable.gradPot_le_norm', 'sig_shift', 'BoundedSeparable.contraction'], [1], ''],
      [T`By the optimality conditions of the margin problem, the margins of the support vectors at $w_\lambda$ are at most $\ln\frac1{\lambda\ln(1/\lambda)}+O(1)$.`, ['BoundedSeparable.kkt', 'BoundedSeparable.support_margin_le'], [1], ''],
      [T`These vectors span the data, so $\nabla L$ is strongly monotone around $w_\lambda$ along the data span, with modulus of order $\lambda\ln(1/\lambda)$.`, ['sig_diff_mul_ge', 'exists_frame_bound', 'BoundedSeparable.exists_expansion'], [3], ''],
      [T`One GD step pulls null sets back to null sets, because its Jacobian determinant is analytic and not identically zero along each line parallel to $w^*$.`, ['exists_det_ne_zero', 'analyticAt_det_line', 'quasiMeasurePreserving_gdMap'], [], 'This replaces the claim about isolated zeros.'],
      [T`Hence for almost every $w_0$ the projection of $w_t$ on the data span never lands exactly on $w_\lambda$.`, ['proj_gdMap', 'BoundedSeparable.ae_ne'], [5], ''],
      [T`For $\eta\ge C_2\eta_{\rm crit}$ the projected distance to $w_\lambda$ at least doubles whenever it is at most $1$, so it exceeds $1$ infinitely often, and strong convexity turns this into (ii).`, ['regRisk_strong', 'theorem7'], [2, 4, 6], ''],
    ],
  },
  {
    id: 'theorem-8', label: 'Theorem 8', title: 'Global convergence in dimension one', def: 'Theorem8', theorem: 'theorem8', files: ['Basic', 'EoS', 'Upper', 'Lower', 'OneDim'],
    summary: T`On a line, every stepsize below the critical one converges from every start.`,
    statement: setting + T`Suppose the space is one-dimensional. There are $C_0,C_1>1$ depending on the data but not on $\lambda$ or $\eta$ such that for every $\lambda\le1/C_0$, $\eta\le\frac1{C_1\lambda\ln(1/\lambda)}$ and $w_0$, GD converges, and \[t=O\Big(\frac1{\eta\lambda}\ln\frac{|w_0|+1}{\varepsilon\lambda\ln(1/\lambda)}\Big)\] steps suffice for $\tilde L(w_t)-\min\tilde L\le\varepsilon$.`,
    reading: T`For a Hilbert space of dimension one and separable data with $n\ge1$, there are $C_0,C_1>1$ and $C_2>0$ depending only on the data such that, for positive $\lambda$ and $\eta$ in the stated ranges and any $w_0$, the iterates converge to $w_\lambda$, and for $0<\varepsilon\le1$ the error is at most $\varepsilon$ at every step $t$ above $C_2$ times the stated number.`,
    gap: { relation: 'lean-weaker', note: T`Lean assumes $\varepsilon\le1$. The printed number of steps is negative for very large $\varepsilon$. For a given step count Lean says more: every later step works too.` },
    steps: [
      [T`Along $w^*$ the step reads $c_{t+1}=c_t-\eta(\lambda c_t-S(c_t))$, where $S(c)=\frac1n\sum_i\frac{z_i}{1+e^{z_ic}}$ and $z_i=y_ix_i^\top w^*$.`, ['lineGrad', 'inner_gradEmp_smul'], [], ''],
      [T`At the minimizer $S(c_\lambda)=\lambda c_\lambda$, which is of order $\lambda\ln(1/\lambda)$.`, ['BoundedSeparable.grad_min', 'BoundedSeparable.norm_min_le'], [1], 'The paper uses an asymptotic expansion of the minimizer here.'],
      [T`The function $S$ is decreasing with values in $[0,1]$, and its relative rate of decrease is at most one.`, ['BoundedSeparable.lineGrad_nonneg', 'BoundedSeparable.lineGrad_le_one', 'BoundedSeparable.lineGrad_sub'], [1], ''],
      [T`So for small $\eta\lambda\ln(1/\lambda)$ the error $c_t-c_\lambda$ crosses zero at most once, overshoots by at most $\eta$, and otherwise shrinks by $1-\eta\lambda$ per step.`, ['overshoot_once'], [2, 3], 'A statement about sequences of real numbers.'],
      [T`The gap in $\tilde L$ is at most $2\|w_t-w_\lambda\|^2$, which gives the number of steps.`, ['theorem8'], [4], ''],
    ],
  },
]

const files = Object.fromEntries([...new Set(results.flatMap(r => r.files))].map(f => [f, read(`LargeStepsizes/${f}.lean`)]))
const spec = parseLean(read('LargeStepsizes/Defs.lean') + '\n' + read('LargeStepsizes/Statements.lean'))
const strip = code => code.replace(/\/-[\s\S]*?-\//g, '').replace(/^\s*--.*\n/gm, '').trim()
const byShort = name => { const d = spec.find(x => x.name === `LargeStepsizes.${name}`); if (!d) throw new Error(`No statement ${name}`); return d }
// The statement after every definition it rests on, in source order.
function targetOf(...names) {
  const need = new Set()
  const add = d => { if (!need.has(d)) { need.add(d); d.uses.forEach(u => add(spec.find(x => x.name === u))) } }
  names.forEach(n => add(byShort(n)))
  const vars = 'variable {H : Type*} [NormedAddCommGroup H] [InnerProductSpace ℝ H] {n : ℕ}'
  return [vars, ...spec.filter(d => need.has(d)).map(d => strip(d.code))].join('\n\n')
}

// The Blueprint quotes the step as plain text: its first words outside a formula.
const quote = text => { const plain = text.split(/\$[^$]*\$/).map(t => t.replace(/^[\s,.;]+|[\s,.;:]+$/g, '')); return (plain.find(t => t.split(' ').length > 2) ?? plain[0]).split(' ').slice(0, 9).join(' ') }
const pairs = results.map(({ id, label, title, summary, statement, reading, gap, routeNote, def, also, theorem, files: used, steps }) => {
  const proof = steps.map(s => s[0]).join('\n\n'), split = splitSteps(proof)
  if (split.length !== steps.length) throw new Error(`${id}: ${steps.length} steps written, ${split.length} read back`)
  const at = i => ({ step: split[i].hash, stepLabel: split[i].id })
  const target = targetOf(def, ...(also ? [also] : []))
  const pair = {
    id: `large-stepsizes-${id}`, name: `${label}: ${title}`, label, title, summary, statement, proof, target, files: used, theorem: `LargeStepsizes.${theorem}`, status: 'checked', reading, gap, routeNote,
    routeMap: { source: 'draft', links: steps.map((s, i) => ({ ...at(i), decls: s[1].map(d => `LargeStepsizes.${d}`), note: s[3] })), noLean: [] },
    stepGraph: { source: 'draft', edges: steps.flatMap((s, i) => s[2].length ? [{ step: split[i].hash, uses: s[2].map(n => split[n - 1].hash), evidence: quote(s[0]) }] : []) },
  }
  return { ...pair, evidence: hashText(JSON.stringify([statement, proof, target, used.map(f => files[f])])) }
})
fs.writeFileSync(path.join(here, 'public/data/large-stepsizes.json'), JSON.stringify({ files, pairs }, null, 1) + '\n')
console.log(`${pairs.length} results, ${Object.keys(files).length} Lean files`)
