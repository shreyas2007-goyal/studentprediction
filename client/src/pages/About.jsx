import React from 'react';
import {
  GraduationCap,
  BookOpen,
  HelpCircle,
  ShieldAlert,
  Code2,
  FileCheck2
} from 'lucide-react';

export default function About() {
  const faqs = [
    {
      q: 'Why separate Regression and Classification workflows?',
      a: 'Regression predicts the exact continuous grade (G3 in [0, 20]), which is critical for identifying honors candidates and measuring score variance. Classification applies an institutional threshold (Pass: G3 >= 10, Fail: G3 < 10) to compute calibrated failure probabilities and trigger early academic counseling.'
    },
    {
      q: 'How does the system strictly prevent target leakage?',
      a: 'In Early Warning Mode, midterm examination scores (G1 and G2) are strictly excluded from the feature space, along with any features derived from G3. This ensures the model only uses enrollment, behavioral, and demographic indicators available prior to midterms.'
    },
    {
      q: 'Why prioritize Fail-Recall over Accuracy in early warning systems?',
      a: 'A False Negative (predicting Pass for a student who ultimately fails) represents a severe pedagogical failure because that student receives no intervention. A False Positive (predicting Fail for a student who passes) simply results in extra tutoring with zero harm. Therefore, Fail-Recall is the primary optimization metric.'
    },
    {
      q: 'How is algorithmic fairness evaluated?',
      a: 'The system computes the Disparate Impact Ratio across sensitive attributes (Gender, Residence, Parental Education) using the EEOC 80% Four-Fifths rule. It also evaluates Equal Opportunity Difference to verify that the true positive rate is balanced across demographic subgroups.'
    },
    {
      q: 'Why is the MERN stack coupled with a Python ML engine?',
      a: 'This represents enterprise microservice architecture: MongoDB provides flexible document storage for student records and audit trails; Express.js provides a high-throughput REST API; React delivers a rich, responsive user interface; and Python serves the mathematical estimators (Scikit-Learn, SciPy).'
    }
  ];

  return (
    <div className="p-8 max-w-7xl mx-auto space-y-8">
      {/* Header */}
      <div>
        <h2 className="text-2xl font-extrabold text-white tracking-tight flex items-center gap-2">
          <GraduationCap className="w-6 h-6 text-cyan-400" />
          Academic Theory, Architecture & Viva Voce Guide
        </h2>
        <p className="text-xs text-slate-400 mt-1">
          Theoretical foundation and defense questions for academic examiners and evaluators.
        </p>
      </div>

      {/* Mathematical Formulations */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="p-6 rounded-3xl glass-panel space-y-3 border border-white/5">
          <div className="flex items-center gap-2 text-cyan-400 font-bold text-sm">
            <Code2 className="w-4 h-4" />
            1. Multiple Linear Regression (OLS)
          </div>
          <p className="text-xs text-slate-300 leading-relaxed font-mono bg-slate-900/80 p-3 rounded-xl border border-white/5">
            ŷ = β₀ + β₁x₁ + β₂x₂ + ... + βₚxₚ
          </p>
          <p className="text-xs text-slate-400 leading-relaxed">
            Minimizes the Residual Sum of Squares (RSS). Coefficients are standardized to enable direct comparison of feature effect sizes on final grades.
          </p>
        </div>

        <div className="p-6 rounded-3xl glass-panel space-y-3 border border-white/5">
          <div className="flex items-center gap-2 text-emerald-400 font-bold text-sm">
            <Code2 className="w-4 h-4" />
            2. Logistic Sigmoid Function
          </div>
          <p className="text-xs text-slate-300 leading-relaxed font-mono bg-slate-900/80 p-3 rounded-xl border border-white/5">
            P(Pass | x) = 1 / (1 + e^(-(wᵀx + b)))
          </p>
          <p className="text-xs text-slate-400 leading-relaxed">
            Maps arbitrary real linear combinations into calibrated probabilities bounded in [0, 1], with standard threshold 0.5 defining Pass vs Fail.
          </p>
        </div>

        <div className="p-6 rounded-3xl glass-panel space-y-3 border border-white/5">
          <div className="flex items-center gap-2 text-purple-400 font-bold text-sm">
            <Code2 className="w-4 h-4" />
            3. EEOC 80% Four-Fifths Fairness Rule
          </div>
          <p className="text-xs text-slate-300 leading-relaxed font-mono bg-slate-900/80 p-3 rounded-xl border border-white/5">
            Disparate Impact = P(Pass | Group A) / P(Pass | Group B) ≥ 0.80
          </p>
          <p className="text-xs text-slate-400 leading-relaxed">
            Standard regulatory criterion establishing that favorable outcomes for an unprivileged demographic group must equal at least 80% of the reference group rate.
          </p>
        </div>

        <div className="p-6 rounded-3xl glass-panel space-y-3 border border-white/5">
          <div className="flex items-center gap-2 text-amber-400 font-bold text-sm">
            <Code2 className="w-4 h-4" />
            4. Silhouette Coefficient
          </div>
          <p className="text-xs text-slate-300 leading-relaxed font-mono bg-slate-900/80 p-3 rounded-xl border border-white/5">
            s(i) = (b(i) - a(i)) / max(a(i), b(i)) ∈ [-1, +1]
          </p>
          <p className="text-xs text-slate-400 leading-relaxed">
            Evaluates cluster separation and intra-cluster cohesion for unsupervised K-Means and Hierarchical Agglomerative clustering.
          </p>
        </div>
      </div>

      {/* Viva Voce Defense FAQ */}
      <div className="p-6 rounded-3xl glass-panel space-y-5">
        <h3 className="text-base font-bold text-white flex items-center gap-2">
          <HelpCircle className="w-4 h-4 text-cyan-400" />
          Viva Voce Defense & Examiner Examination Guide
        </h3>
        <div className="space-y-4">
          {faqs.map((faq, idx) => (
            <div key={idx} className="p-4 rounded-2xl bg-slate-900/60 border border-white/5 space-y-2">
              <h4 className="text-xs font-bold text-cyan-300 flex items-start gap-2">
                <span className="font-mono text-cyan-500">Q{idx + 1}:</span>
                {faq.q}
              </h4>
              <p className="text-xs text-slate-300 leading-relaxed pl-6">
                {faq.a}
              </p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
