import React from 'react';
import { GraduationCap, HelpCircle, Code2, ArrowRight } from 'lucide-react';

export default function About() {
  const workflowSteps = [
    { step: '1. Ingestion', desc: 'UCI Math (395) & Portuguese (649) CSVs', color: 'pastel-kpi-lavender' },
    { step: '2. Cleaning', desc: 'SimpleImputer + Outlier Audit + ColumnTransformer', color: 'pastel-kpi-mint' },
    { step: '3. Leakage Gate', desc: 'Early Warning (No G1/G2) vs Academic Stage', color: 'pastel-kpi-coral' },
    { step: '4. Modeling & XAI', desc: 'OLS, Logistic, Tree, SVM, K-Means & Fair Audit', color: 'pastel-kpi-lavender' }
  ];

  const faqs = [
    {
      q: 'Why separate Regression and Classification workflows?',
      a: 'Regression estimates the exact continuous examination grade (G3 on 0–20), aiding scholarship and rank tracking. Classification applies the passing cutoff (Pass: G3 ≥ 10, Fail: G3 < 10) to compute failure risk probabilities for early academic counseling.'
    },
    {
      q: 'How does the system strictly prevent target leakage?',
      a: 'G3 is never included among predictors. Furthermore, Early Warning Mode removes midterm grades (G1 and G2) so pre-semester predictions rely strictly on student enrollment, attendance, study habits, and family support.'
    },
    {
      q: 'Why prioritize Fail Recall over raw Accuracy in early-warning models?',
      a: 'Missing an academically struggling student (False Negative for Fail) carries a severe pedagogical cost because intervention never occurs. A false alarm simply provides extra tutoring, so Fail Recall is prioritized.'
    },
    {
      q: 'How is demographic fairness evaluated across student subgroups?',
      a: 'The platform audits Gender, School, Urban/Rural Residence, and Parental Education against the EEOC 80% Four-Fifths rule (Disparate Impact ≥ 0.80) alongside Equal Opportunity Difference.'
    }
  ];

  return (
    <div className="space-y-5">
      <div className="sa-card p-5">
        <h2 className="text-base font-extrabold text-[#1D2433] flex items-center gap-2">
          <GraduationCap className="w-5 h-5 text-[#5267F2]" />
          Module 1 & Academic Architecture: Theory & Viva Defense Guide
        </h2>
        <p className="text-xs text-[#8A94A6] mt-0.5">
          Machine Learning pipeline specifications, mathematical formulations, and examiner FAQs
        </p>

        {/* Visual Pipeline Strip */}
        <div className="grid grid-cols-1 md:grid-cols-4 gap-3 mt-5">
          {workflowSteps.map((w, i) => (
            <div key={i} className={`${w.color} rounded-2xl p-4 relative`}>
              <span className="text-xs font-extrabold text-[#1D2433] block">{w.step}</span>
              <p className="text-[11px] text-[#525E75] mt-1 leading-snug">{w.desc}</p>
            </div>
          ))}
        </div>
      </div>

      {/* Formulations Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <div className="sa-card p-5 space-y-2.5">
          <div className="flex items-center gap-2 text-xs font-extrabold text-[#5267F2]">
            <Code2 className="w-4 h-4" />
            Multiple Linear Regression (OLS)
          </div>
          <p className="text-xs font-mono font-bold text-[#1D2433] bg-[#F7F9FC] p-3 rounded-xl border border-[#EDF1F7]">
            ŷ = β₀ + β₁x₁ + β₂x₂ + ... + βₚxₚ
          </p>
          <p className="text-xs text-[#64748B]">Minimizes residual sum of squares for continuous grade prediction on 0–20 scale.</p>
        </div>

        <div className="sa-card p-5 space-y-2.5">
          <div className="flex items-center gap-2 text-xs font-extrabold text-[#289E68]">
            <Code2 className="w-4 h-4" />
            Logistic Regression Probability
          </div>
          <p className="text-xs font-mono font-bold text-[#1D2433] bg-[#F7F9FC] p-3 rounded-xl border border-[#EDF1F7]">
            P(Pass | x) = 1 / (1 + exp(-(wᵀx + b)))
          </p>
          <p className="text-xs text-[#64748B]">Outputs calibrated probabilities bounded in [0, 1] for three-tier risk stratification.</p>
        </div>
      </div>

      {/* Viva FAQs */}
      <div className="sa-card p-5 space-y-3">
        <h3 className="text-sm font-bold text-[#1D2433] flex items-center gap-2">
          <HelpCircle className="w-4 h-4 text-[#8574F7]" />
          Viva Voce Defense Questions
        </h3>
        <div className="space-y-3">
          {faqs.map((faq, idx) => (
            <div key={idx} className="p-4 rounded-xl bg-[#F9FAFD] border border-[#EDF1F7] space-y-1">
              <h4 className="text-xs font-bold text-[#5267F2]">Q{idx + 1}: {faq.q}</h4>
              <p className="text-xs text-[#525E75] leading-relaxed">{faq.a}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
