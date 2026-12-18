"""
Chart Image Generator producing high-DPI PNG and JPEG images from active datasets.
Uses Matplotlib Figure OO API (thread-safe, Agg backend) + Seaborn styling.
"""
import io
from typing import Dict, Any, Optional, List
import numpy as np
import pandas as pd
import matplotlib
matplotlib.use("Agg")
from matplotlib.figure import Figure
from matplotlib.backends.backend_agg import FigureCanvasAgg
from matplotlib.gridspec import GridSpec
import seaborn as sns

PALETTE = {
    "indigo": "#5267F2",
    "lavender": "#8574F7",
    "mint": "#49C98E",
    "coral": "#EE786A",
    "peach": "#F5A479",
    "ink": "#1D2433",
    "muted": "#64748B",
    "grid": "#E5EAF3",
    "bg": "#FFFFFF",
    "card": "#F8FAFC",
}


def _render_figure_bytes(fig: Figure, img_format: str = "png", dpi: int = 200) -> bytes:
    """Renders a Matplotlib Figure into crisp PNG or JPEG bytes."""
    fmt = "jpeg" if str(img_format).lower() in {"jpg", "jpeg"} else "png"
    FigureCanvasAgg(fig)
    buf = io.BytesIO()
    save_kwargs: Dict[str, Any] = {
        "format": fmt,
        "dpi": dpi,
        "bbox_inches": "tight",
        "facecolor": fig.get_facecolor(),
    }
    if fmt == "jpeg":
        save_kwargs["pil_kwargs"] = {"quality": 95, "optimize": True}
    fig.savefig(buf, **save_kwargs)
    buf.seek(0)
    return buf.getvalue()


def _resolve_columns(
    df: pd.DataFrame,
    target_col: str,
    valid_features: List[str],
    x_col: Optional[str] = None,
    cat_col: Optional[str] = None,
):
    num_feats = [
        c for c in valid_features
        if c in df.columns and pd.api.types.is_numeric_dtype(df[c]) and df[c].nunique(dropna=True) > 1
    ]
    cat_feats = [
        c for c in valid_features
        if c in df.columns and not pd.api.types.is_numeric_dtype(df[c]) and 1 < df[c].nunique(dropna=True) <= 12
    ]

    # Pick strongest correlated feature as default x_col
    chosen_x = x_col if x_col in num_feats else None
    if chosen_x is None and num_feats and pd.api.types.is_numeric_dtype(df[target_col]):
        corrs = {}
        for c in num_feats:
            pair = df[[c, target_col]].dropna()
            if len(pair) > 2:
                corrs[c] = abs(float(pair[c].corr(pair[target_col])))
        if corrs:
            chosen_x = max(corrs, key=lambda k: corrs[k] if not np.isnan(corrs[k]) else -1)
    if chosen_x is None and num_feats:
        chosen_x = num_feats[0]

    chosen_cat = cat_col if cat_col in cat_feats else (cat_feats[0] if cat_feats else None)
    return num_feats, cat_feats, chosen_x, chosen_cat


def generate_chart_image(
    df: pd.DataFrame,
    dataset_name: str,
    target_col: str,
    cutoff: float,
    valid_features: List[str],
    chart_type: str = "summary_poster",
    img_format: str = "png",
    x_col: Optional[str] = None,
    cat_col: Optional[str] = None,
    custom_title: Optional[str] = None,
    record_index: int = 0,
    dpi: int = 200,
) -> Dict[str, Any]:
    """Generates a visual chart or multi-panel summary poster in PNG or JPEG format."""
    sns.set_theme(style="whitegrid", rc={"axes.edgecolor": PALETTE["grid"], "grid.color": PALETTE["grid"]})

    is_num_target = target_col in df.columns and pd.api.types.is_numeric_dtype(df[target_col])
    num_feats, cat_feats, chosen_x, chosen_cat = _resolve_columns(df, target_col, valid_features, x_col, cat_col)
    reg_series = pd.to_numeric(df[target_col], errors="coerce") if is_num_target else None

    if chart_type in ("summary_poster", "tracking_summary"):
        fig = Figure(figsize=(13.5, 8.8), facecolor=PALETTE["bg"])
        title_str = custom_title or f"{dataset_name} — Dataset Visual Summary ({len(df):,} Records)"
        fig.suptitle(title_str, fontsize=15, fontweight="bold", color=PALETTE["ink"], y=0.98)

        # Panel 1: Target Score Distribution
        ax1 = fig.add_subplot(2, 2, 1)
        if is_num_target and reg_series is not None:
            clean_y = reg_series.dropna()
            pass_vals = clean_y[clean_y >= float(cutoff)]
            fail_vals = clean_y[clean_y < float(cutoff)]
            bins = np.histogram_bin_edges(clean_y, bins=min(20, max(8, int(clean_y.nunique()))))
            if len(pass_vals) > 0:
                ax1.hist(pass_vals, bins=bins, color=PALETTE["mint"], alpha=0.85, label=f"Pass (>= {cutoff})", edgecolor="#FFF")
            if len(fail_vals) > 0:
                ax1.hist(fail_vals, bins=bins, color=PALETTE["coral"], alpha=0.85, label=f"At-Risk (< {cutoff})", edgecolor="#FFF")
            ax1.axvline(float(cutoff), color=PALETTE["indigo"], linestyle="--", linewidth=1.8, label=f"Cutoff: {cutoff}")
            ax1.legend(frameon=False, fontsize=8.5)
        else:
            vc = df[target_col].astype(str).value_counts().head(8)
            ax1.bar(vc.index, vc.values, color=PALETTE["indigo"], alpha=0.88)
        ax1.set_title(f"1. {target_col} Distribution", fontsize=11, fontweight="bold", color=PALETTE["ink"], pad=8)
        ax1.set_xlabel(target_col, fontsize=9, color=PALETTE["muted"])
        ax1.set_ylabel("Students", fontsize=9, color=PALETTE["muted"])

        # Panel 2: Top Numeric Feature Scatter vs Target + OLS Trendline
        ax2 = fig.add_subplot(2, 2, 2)
        if chosen_x and is_num_target:
            pair = df[[chosen_x, target_col]].apply(pd.to_numeric, errors="coerce").dropna()
            if len(pair) > 700:
                pair = pair.sample(n=700, random_state=42)
            ax2.scatter(pair[chosen_x], pair[target_col], color=PALETTE["indigo"], alpha=0.38, s=22, edgecolors="none")
            if pair[chosen_x].nunique() > 1:
                m, b = np.polyfit(pair[chosen_x], pair[target_col], 1)
                xs = np.linspace(pair[chosen_x].min(), pair[chosen_x].max(), 50)
                ax2.plot(xs, m * xs + b, color=PALETTE["coral"], linewidth=2.2, label="OLS Trend")
                r_val = float(pair[chosen_x].corr(pair[target_col]))
                ax2.legend([f"OLS Trend (r = {r_val:+.2f})"], frameon=False, fontsize=8.5)
            ax2.set_title(f"2. {chosen_x} vs {target_col}", fontsize=11, fontweight="bold", color=PALETTE["ink"], pad=8)
            ax2.set_xlabel(chosen_x, fontsize=9, color=PALETTE["muted"])
            ax2.set_ylabel(target_col, fontsize=9, color=PALETTE["muted"])
        else:
            ax2.text(0.5, 0.5, "Numeric scatter requires numeric predictor & target", ha="center", va="center", fontsize=9, color=PALETTE["muted"])
            ax2.set_axis_off()

        # Panel 3: Category Group Performance Bar Chart
        ax3 = fig.add_subplot(2, 2, 3)
        if chosen_cat and is_num_target:
            grp = df.groupby(chosen_cat, observed=True)[target_col].mean().sort_values(ascending=True)
            colors = [PALETTE["mint"] if v >= float(cutoff) else PALETTE["peach"] for v in grp.values]
            bars = ax3.barh(grp.index.astype(str), grp.values, color=colors, height=0.55)
            ax3.bar_label(bars, fmt="%.1f", padding=4, fontsize=8.5, color=PALETTE["ink"], fontweight="bold")
            ax3.set_title(f"3. Mean {target_col} by {chosen_cat}", fontsize=11, fontweight="bold", color=PALETTE["ink"], pad=8)
            ax3.set_xlabel(f"Mean {target_col}", fontsize=9, color=PALETTE["muted"])
        else:
            ax3.text(0.5, 0.5, "No categorical breakdown available", ha="center", va="center", fontsize=9, color=PALETTE["muted"])
            ax3.set_axis_off()

        # Panel 4: Top Feature Pearson Correlations
        ax4 = fig.add_subplot(2, 2, 4)
        if is_num_target and num_feats:
            corrs = []
            for c in num_feats:
                pair = df[[c, target_col]].dropna()
                if len(pair) > 2 and pair[c].nunique() > 1:
                    rv = float(pair[c].corr(pair[target_col]))
                    if not np.isnan(rv):
                        corrs.append((c, rv))
            corrs.sort(key=lambda t: abs(t[1]), reverse=True)
            top_c = corrs[:8][::-1]
            if top_c:
                names = [t[0] for t in top_c]
                vals = [t[1] for t in top_c]
                bar_colors = [PALETTE["mint"] if v >= 0 else PALETTE["coral"] for v in vals]
                bars4 = ax4.barh(names, vals, color=bar_colors, height=0.58)
                ax4.bar_label(bars4, fmt="%.2f", padding=3, fontsize=8, color=PALETTE["ink"])
                ax4.axvline(0, color=PALETTE["muted"], linewidth=0.9)
            ax4.set_title(f"4. Top Feature Correlations with {target_col}", fontsize=11, fontweight="bold", color=PALETTE["ink"], pad=8)
            ax4.set_xlabel("Pearson r", fontsize=9, color=PALETTE["muted"])
        else:
            ax4.set_axis_off()

        fig.tight_layout(rect=[0, 0.02, 1, 0.94])

    elif chart_type == "score_distribution":
        fig = Figure(figsize=(9.5, 5.4), facecolor=PALETTE["bg"])
        ax = fig.add_subplot(1, 1, 1)
        if is_num_target and reg_series is not None:
            clean_y = reg_series.dropna()
            sns.histplot(clean_y, bins=min(22, max(8, int(clean_y.nunique()))), kde=True, color=PALETTE["indigo"], ax=ax, edgecolor="#FFF")
            ax.axvline(float(cutoff), color=PALETTE["coral"], linestyle="--", linewidth=2, label=f"Pass Cutoff ({cutoff})")
            ax.axvline(float(clean_y.mean()), color=PALETTE["mint"], linestyle="-.", linewidth=2, label=f"Mean ({clean_y.mean():.2f})")
            ax.legend(frameon=False)
        else:
            vc = df[target_col].astype(str).value_counts().head(12)
            ax.bar(vc.index, vc.values, color=PALETTE["lavender"])
        ax.set_title(custom_title or f"{dataset_name}: {target_col} Distribution", fontsize=13, fontweight="bold", color=PALETTE["ink"])
        ax.set_xlabel(target_col, fontsize=10, color=PALETTE["muted"])
        ax.set_ylabel("Count", fontsize=10, color=PALETTE["muted"])
        fig.tight_layout()

    elif chart_type == "scatter_trend":
        fig = Figure(figsize=(9.5, 5.6), facecolor=PALETTE["bg"])
        ax = fig.add_subplot(1, 1, 1)
        feat = chosen_x or target_col
        pair = df[[feat, target_col]].apply(pd.to_numeric, errors="coerce").dropna() if feat in df.columns and is_num_target else pd.DataFrame()
        if not pair.empty:
            sample = pair.sample(n=min(1000, len(pair)), random_state=42)
            ax.scatter(sample[feat], sample[target_col], color=PALETTE["indigo"], alpha=0.45, s=30, edgecolors="#FFF", linewidth=0.4)
            if sample[feat].nunique() > 1:
                m, b = np.polyfit(sample[feat], sample[target_col], 1)
                xs = np.linspace(sample[feat].min(), sample[feat].max(), 100)
                r_val = float(pair[feat].corr(pair[target_col]))
                ax.plot(xs, m * xs + b, color=PALETTE["coral"], linewidth=2.5, label=f"Fit: y = {m:.2f}x + {b:.2f} (r = {r_val:+.3f})")
                ax.legend(frameon=True, facecolor="#FFF")
        ax.set_title(custom_title or f"{dataset_name}: {feat} vs {target_col}", fontsize=13, fontweight="bold", color=PALETTE["ink"])
        ax.set_xlabel(feat, fontsize=10, color=PALETTE["muted"])
        ax.set_ylabel(target_col, fontsize=10, color=PALETTE["muted"])
        fig.tight_layout()

    elif chart_type == "correlation_heatmap":
        cols = ([target_col] if is_num_target else []) + [c for c in num_feats if c != target_col][:9]
        cols = list(dict.fromkeys(cols))
        fig = Figure(figsize=(10, 7.2), facecolor=PALETTE["bg"])
        ax = fig.add_subplot(1, 1, 1)
        if len(cols) >= 2:
            corr = df[cols].corr().round(2)
            sns.heatmap(corr, annot=True, fmt=".2f", cmap="coolwarm", center=0, linewidths=0.6, ax=ax, cbar_kws={"shrink": 0.8})
            ax.set_title(custom_title or f"{dataset_name}: Pearson Correlation Heatmap", fontsize=13, fontweight="bold", color=PALETTE["ink"], pad=12)
        else:
            ax.text(0.5, 0.5, "At least 2 numeric columns required", ha="center", va="center")
            ax.set_axis_off()
        fig.tight_layout()

    elif chart_type == "categorical_breakdown":
        fig = Figure(figsize=(9.5, 5.4), facecolor=PALETTE["bg"])
        ax = fig.add_subplot(1, 1, 1)
        grp_col = chosen_cat
        if grp_col and is_num_target:
            sns.boxplot(data=df, x=grp_col, y=target_col, hue=grp_col, palette="Set2", legend=False, ax=ax)
            ax.axhline(float(cutoff), color=PALETTE["coral"], linestyle="--", linewidth=1.6, label=f"Cutoff: {cutoff}")
            ax.legend(frameon=False)
            ax.set_title(custom_title or f"{dataset_name}: {target_col} across {grp_col}", fontsize=13, fontweight="bold", color=PALETTE["ink"])
        else:
            ax.text(0.5, 0.5, "Select a categorical factor and numeric target", ha="center", va="center")
            ax.set_axis_off()
        fig.tight_layout()

    elif chart_type == "seaborn_violin_swarm":
        fig = Figure(figsize=(10.2, 5.8), facecolor=PALETTE["bg"])
        ax = fig.add_subplot(1, 1, 1)
        if is_num_target and reg_series is not None:
            plot_df = df.copy()
            plot_df["_target_num"] = reg_series
            plot_df["_Outcome"] = np.where(plot_df["_target_num"] >= float(cutoff), "Pass / Positive", "At-Risk")
            plot_df = plot_df.dropna(subset=["_target_num"])
            grp_col = chosen_cat if chosen_cat and chosen_cat in plot_df.columns else "_Outcome"
            top_cats = plot_df[grp_col].astype(str).value_counts().head(6).index.tolist()
            sub = plot_df[plot_df[grp_col].astype(str).isin(top_cats)].copy()
            sub[grp_col] = sub[grp_col].astype(str)
            if len(sub) > 900:
                strip_sub = sub.sample(n=900, random_state=42)
            else:
                strip_sub = sub
            pal = {"Pass / Positive": PALETTE["mint"], "At-Risk": PALETTE["coral"]} if grp_col == "_Outcome" else "pastel"
            sns.violinplot(data=sub, x=grp_col, y="_target_num", hue=grp_col, palette=pal, legend=False, inner="quartile", cut=0, linewidth=1.2, ax=ax)
            sns.stripplot(data=strip_sub, x=grp_col, y="_target_num", color=PALETTE["ink"], alpha=0.35, size=3.2, jitter=0.22, ax=ax)
            ax.axhline(float(cutoff), color=PALETTE["indigo"], linestyle="--", linewidth=1.8, label=f"Cutoff: {cutoff}")
            ax.legend(frameon=False)
            ax.set_title(custom_title or f"{dataset_name}: Seaborn Violin & Swarm ({target_col} by {grp_col if grp_col != '_Outcome' else 'Outcome Tier'})", fontsize=12.5, fontweight="bold", color=PALETTE["ink"], pad=10)
            ax.set_xlabel("Outcome Segment" if grp_col == "_Outcome" else grp_col, fontsize=10, color=PALETTE["muted"])
            ax.set_ylabel(target_col, fontsize=10, color=PALETTE["muted"])
        else:
            ax.text(0.5, 0.5, "Violin + Swarm requires a numeric target variable", ha="center", va="center", color=PALETTE["muted"])
            ax.set_axis_off()
        fig.tight_layout()

    elif chart_type == "seaborn_kde_split":
        fig = Figure(figsize=(10.2, 5.6), facecolor=PALETTE["bg"])
        ax = fig.add_subplot(1, 1, 1)
        feat = chosen_x or (target_col if is_num_target else None)
        if feat and feat in df.columns:
            num_s = pd.to_numeric(df[feat], errors="coerce")
            if is_num_target and reg_series is not None:
                is_pass = reg_series >= float(cutoff)
            else:
                vc_top = df[target_col].astype(str).mode()
                pos_lbl = vc_top.iloc[0] if len(vc_top) else ""
                is_pass = df[target_col].astype(str) == str(pos_lbl)
            pass_s = num_s[is_pass].dropna()
            fail_s = num_s[~is_pass].dropna()
            plotted_any = False
            if len(pass_s) >= 5 and pass_s.nunique() > 1:
                sns.kdeplot(pass_s, fill=True, alpha=0.35, linewidth=2.2, color=PALETTE["mint"], label=f"Pass / Positive (n={len(pass_s)}, med={pass_s.median():.1f})", ax=ax)
                sns.rugplot(pass_s.sample(n=min(150, len(pass_s)), random_state=42), color=PALETTE["mint"], alpha=0.45, ax=ax)
                ax.axvline(float(pass_s.median()), color=PALETTE["mint"], linestyle="--", linewidth=1.4)
                plotted_any = True
            if len(fail_s) >= 5 and fail_s.nunique() > 1:
                sns.kdeplot(fail_s, fill=True, alpha=0.32, linewidth=2.2, color=PALETTE["coral"], label=f"At-Risk (n={len(fail_s)}, med={fail_s.median():.1f})", ax=ax)
                sns.rugplot(fail_s.sample(n=min(150, len(fail_s)), random_state=42), color=PALETTE["coral"], alpha=0.45, ax=ax)
                ax.axvline(float(fail_s.median()), color=PALETTE["coral"], linestyle=":", linewidth=1.4)
                plotted_any = True
            if not plotted_any:
                clean_f = num_s.dropna()
                if len(clean_f) > 1:
                    sns.histplot(clean_f, kde=clean_f.nunique() > 2, color=PALETTE["indigo"], ax=ax)
            if plotted_any:
                ax.legend(frameon=False, fontsize=9)
            ax.set_title(custom_title or f"{dataset_name}: Seaborn Pass vs At-Risk Density ({feat})", fontsize=12.5, fontweight="bold", color=PALETTE["ink"], pad=10)
            ax.set_xlabel(feat, fontsize=10, color=PALETTE["muted"])
            ax.set_ylabel("Probability Density", fontsize=10, color=PALETTE["muted"])
        else:
            ax.text(0.5, 0.5, "No numeric predictor available for KDE density split", ha="center", va="center", color=PALETTE["muted"])
            ax.set_axis_off()
        fig.tight_layout()

    elif chart_type == "seaborn_joint_reg":
        fig = Figure(figsize=(9.8, 7.2), facecolor=PALETTE["bg"])
        feat = chosen_x or target_col
        pair = df[[feat, target_col]].apply(pd.to_numeric, errors="coerce").dropna() if feat in df.columns and is_num_target and feat != target_col else pd.DataFrame()
        if len(pair) >= 4 and pair[feat].nunique() > 1 and pair[target_col].nunique() > 1:
            sample = pair.sample(n=min(800, len(pair)), random_state=42).copy()
            sample["_Outcome"] = np.where(sample[target_col] >= float(cutoff), "Pass / Positive", "At-Risk")
            gs = GridSpec(4, 4, figure=fig, hspace=0.08, wspace=0.08)
            ax_main = fig.add_subplot(gs[1:4, 0:3])
            ax_top = fig.add_subplot(gs[0, 0:3], sharex=ax_main)
            ax_right = fig.add_subplot(gs[1:4, 3], sharey=ax_main)

            sns.scatterplot(
                data=sample, x=feat, y=target_col, hue="_Outcome",
                palette={"Pass / Positive": PALETTE["mint"], "At-Risk": PALETTE["coral"]},
                alpha=0.6, s=36, edgecolor="#FFF", linewidth=0.4, ax=ax_main
            )
            sns.regplot(
                data=sample, x=feat, y=target_col, scatter=False, ci=95,
                line_kws={"color": PALETTE["indigo"], "linewidth": 2.4}, ax=ax_main
            )
            r_val = float(pair[feat].corr(pair[target_col]))
            ax_main.axhline(float(cutoff), color=PALETTE["muted"], linestyle="--", linewidth=1.2)
            ax_main.set_xlabel(feat, fontsize=10, fontweight="bold", color=PALETTE["muted"])
            ax_main.set_ylabel(target_col, fontsize=10, fontweight="bold", color=PALETTE["muted"])
            ax_main.legend(title=f"Pearson r = {r_val:+.3f} (95% CI)", frameon=True, facecolor="#FFF", fontsize=8.5, title_fontsize=8.5)

            for lbl_val, col_hex in [("Pass / Positive", PALETTE["mint"]), ("At-Risk", PALETTE["coral"])]:
                sub_x = sample.loc[sample["_Outcome"] == lbl_val, feat]
                sub_y = sample.loc[sample["_Outcome"] == lbl_val, target_col]
                if len(sub_x) >= 3 and sub_x.nunique() > 1:
                    sns.kdeplot(x=sub_x, fill=True, alpha=0.35, color=col_hex, ax=ax_top, warn_singular=False)
                if len(sub_y) >= 3 and sub_y.nunique() > 1:
                    sns.kdeplot(y=sub_y, fill=True, alpha=0.35, color=col_hex, ax=ax_right, warn_singular=False)

            ax_top.tick_params(axis="x", labelbottom=False)
            ax_top.tick_params(axis="y", left=False, labelleft=False)
            ax_top.set_ylabel("")
            ax_right.tick_params(axis="y", labelleft=False)
            ax_right.tick_params(axis="x", bottom=False, labelbottom=False)
            ax_right.set_xlabel("")
            for spine in ["top", "right", "left"]:
                ax_top.spines[spine].set_visible(False)
                ax_right.spines[spine].set_visible(False)
            fig.suptitle(custom_title or f"{dataset_name}: Seaborn Marginal Regression & 95% CI ({feat} vs {target_col})", fontsize=12.5, fontweight="bold", color=PALETTE["ink"], y=0.97)
        else:
            ax = fig.add_subplot(1, 1, 1)
            ax.text(0.5, 0.5, "Marginal regression requires distinct numeric predictor and target columns", ha="center", va="center", color=PALETTE["muted"])
            ax.set_axis_off()
        fig.subplots_adjust(top=0.90, bottom=0.10, left=0.10, right=0.96)

    elif chart_type == "seaborn_pairplot_grid":
        cols = ([target_col] if is_num_target else []) + [c for c in num_feats if c != target_col][:3]
        cols = list(dict.fromkeys([c for c in cols if c in df.columns]))
        n_cols = len(cols)
        fig = Figure(figsize=(10.5, 9.0), facecolor=PALETTE["bg"])
        if n_cols >= 2:
            sub = df[cols].apply(pd.to_numeric, errors="coerce").dropna()
            if len(sub) > 450:
                sub = sub.sample(n=450, random_state=42)
            pass_mask = (sub[target_col] >= float(cutoff)) if (is_num_target and target_col in sub.columns) else pd.Series(True, index=sub.index)
            fig.suptitle(custom_title or f"{dataset_name}: Seaborn Multi-Feature Pair Grid", fontsize=13.5, fontweight="bold", color=PALETTE["ink"], y=0.98)
            for i, col_y in enumerate(cols):
                for j, col_x in enumerate(cols):
                    ax = fig.add_subplot(n_cols, n_cols, i * n_cols + j + 1)
                    if i == j:
                        p_vals = sub.loc[pass_mask, col_x].dropna()
                        f_vals = sub.loc[~pass_mask, col_x].dropna()
                        if len(p_vals) >= 4 and p_vals.nunique() > 1:
                            sns.kdeplot(p_vals, fill=True, alpha=0.45, color=PALETTE["mint"], ax=ax, warn_singular=False)
                        if len(f_vals) >= 4 and f_vals.nunique() > 1:
                            sns.kdeplot(f_vals, fill=True, alpha=0.40, color=PALETTE["coral"], ax=ax, warn_singular=False)
                        if (len(p_vals) < 4 or p_vals.nunique() <= 1) and len(sub[col_x].dropna()) > 0:
                            ax.hist(sub[col_x].dropna(), color=PALETTE["indigo"], alpha=0.55)
                        ax.set_yticks([])
                    elif i > j:
                        if sub[col_x].nunique() > 1 and sub[col_y].nunique() > 1:
                            sns.regplot(
                                data=sub, x=col_x, y=col_y,
                                scatter_kws={"alpha": 0.42, "s": 14, "color": PALETTE["indigo"]},
                                line_kws={"color": PALETTE["coral"], "linewidth": 1.6},
                                ci=None, ax=ax
                            )
                        else:
                            ax.scatter(sub[col_x], sub[col_y], s=14, color=PALETTE["indigo"], alpha=0.45)
                    else:
                        rv = float(sub[col_x].corr(sub[col_y])) if sub[col_x].nunique() > 1 and sub[col_y].nunique() > 1 else 0.0
                        if np.isnan(rv):
                            rv = 0.0
                        bg_hex = "#EEF0FE" if rv >= 0.35 else ("#FCEFEB" if rv <= -0.25 else "#F8FAFC")
                        txt_hex = PALETTE["indigo"] if rv >= 0.35 else (PALETTE["coral"] if rv <= -0.25 else PALETTE["ink"])
                        ax.set_facecolor(bg_hex)
                        ax.text(0.5, 0.52, f"r = {rv:+.2f}", ha="center", va="center", fontsize=11, fontweight="bold", color=txt_hex, transform=ax.transAxes)
                        ax.set_xticks([])
                        ax.set_yticks([])

                    if i == n_cols - 1:
                        ax.set_xlabel(col_x, fontsize=8.5, fontweight="bold", color=PALETTE["ink"])
                    else:
                        ax.set_xlabel("")
                        ax.tick_params(labelbottom=False)
                    if j == 0 and i != 0:
                        ax.set_ylabel(col_y, fontsize=8.5, fontweight="bold", color=PALETTE["ink"])
                    elif j == 0:
                        ax.set_ylabel(col_y, fontsize=8.5, fontweight="bold", color=PALETTE["ink"])
                    else:
                        ax.set_ylabel("")
                        ax.tick_params(labelleft=False)
            fig.tight_layout(rect=[0, 0.02, 1, 0.94])
        else:
            ax = fig.add_subplot(1, 1, 1)
            ax.text(0.5, 0.5, "At least 2 numeric columns required for Pair Grid", ha="center", va="center", color=PALETTE["muted"])
            ax.set_axis_off()
            fig.tight_layout()

    else:
        # student_scorecard visual card
        fig = Figure(figsize=(9.5, 5.2), facecolor=PALETTE["bg"])
        ax = fig.add_subplot(1, 1, 1)
        idx = max(0, min(len(df) - 1, int(record_index)))
        row = df.iloc[idx]
        rec_title = row.get("Student_Name") or row.get("student_name") or row.get("Student_ID") or row.get("student_id") or row.get("name") or f"STU-{idx + 1:04d}"
        feats = num_feats[:6]
        if feats:
            norm_stud = []
            norm_mean = []
            for f in feats:
                s = pd.to_numeric(df[f], errors="coerce").dropna()
                lo, hi = float(s.min()), float(s.max())
                span = (hi - lo) if hi > lo else 1.0
                val = float(pd.to_numeric(row.get(f, s.mean()), errors="coerce"))
                norm_stud.append(max(0, min(100, (val - lo) / span * 100)))
                norm_mean.append(max(0, min(100, (float(s.mean()) - lo) / span * 100)))

            x = np.arange(len(feats))
            w = 0.36
            ax.bar(x - w / 2, norm_stud, width=w, color=PALETTE["coral"], label=str(rec_title))
            ax.bar(x + w / 2, norm_mean, width=w, color=PALETTE["indigo"], label="Dataset Mean Benchmark")
            ax.set_xticks(x)
            ax.set_xticklabels(feats, rotation=15, ha="right", fontsize=9)
            ax.set_ylim(0, 112)
            ax.set_ylabel("Percentile Scale (%)", fontsize=9.5, color=PALETTE["muted"])
            ax.legend(frameon=False)
            t_val = row.get(target_col, "--")
            ax.set_title(custom_title or f"{rec_title} Scorecard · {target_col}: {t_val}", fontsize=13, fontweight="bold", color=PALETTE["ink"])
        else:
            ax.set_axis_off()
        fig.tight_layout()

    img_bytes = _render_figure_bytes(fig, img_format=img_format, dpi=dpi)
    ext = "jpg" if str(img_format).lower() in {"jpg", "jpeg"} else "png"
    mime = "image/jpeg" if ext == "jpg" else "image/png"
    return {
        "bytes": img_bytes,
        "mime_type": mime,
        "format": ext,
        "filename": f"{chart_type}_{dataset_name.lower().replace(' ', '_').replace(':', '')}.{ext}",
        "x_col": chosen_x,
        "cat_col": chosen_cat,
    }
