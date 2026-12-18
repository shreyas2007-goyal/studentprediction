"""
Student Clustering module (Unsupervised Learning).
Implements K-Means Clustering and Hierarchical Agglomerative Clustering with Dendrograms,
Elbow Inertia analysis, Silhouette evaluation, and data-driven cluster profiling.
"""
from typing import Dict, Any, List, Tuple
import numpy as np
import pandas as pd
from sklearn.cluster import KMeans, AgglomerativeClustering
from sklearn.decomposition import PCA
from sklearn.metrics import silhouette_score
from sklearn.preprocessing import StandardScaler
from scipy.cluster.hierarchy import dendrogram, linkage
try:
    import plotly.express as px
    import plotly.graph_objects as go
except ImportError:
    from typing import Any as _Any
    class _GoStub:
        Figure = _Any
    px = None
    go = _GoStub()
import matplotlib
matplotlib.use("Agg")
from matplotlib.figure import Figure
from matplotlib.backends.backend_agg import FigureCanvasAgg
import io
import config
from utils.visualizations import apply_academic_styling

DEFAULT_CLUSTER_FEATURES = [
    "studytime",
    "failures",
    "absences",
    "famrel",
    "freetime",
    "goout",
    "Dalc",
    "Walc",
    "health",
    "G1",
    "G2",
    "G3"
]


def _resolve_numeric_cluster_features(df: pd.DataFrame, features: List[str] = None) -> List[str]:
    """Resolves numeric features for clustering, falling back cleanly for custom datasets."""
    excluded = {"passed", "_ml_target_binary", "_ml_target_reg"}
    if features is not None:
        resolved = [
            f for f in features
            if f in df.columns and pd.api.types.is_numeric_dtype(df[f]) and f not in excluded and df[f].nunique(dropna=True) > 1
        ]
    else:
        resolved = [
            f for f in DEFAULT_CLUSTER_FEATURES
            if f in df.columns and pd.api.types.is_numeric_dtype(df[f]) and df[f].nunique(dropna=True) > 1
        ]
    if len(resolved) < 2:
        resolved = [
            c for c in df.select_dtypes(include=["number"]).columns
            if c not in excluded and not df[c].isnull().all() and df[c].nunique(dropna=True) > 1
        ][:12]
    return resolved


def prepare_clustering_data(df: pd.DataFrame, features: List[str] = None) -> Tuple[np.ndarray, StandardScaler, List[str]]:
    """Selects numerical features and applies StandardScaler."""
    features = _resolve_numeric_cluster_features(df, features)
    if not features:
        raise ValueError("Dataset requires at least 2 numerical columns for clustering.")
    X_raw = df[features].dropna().values
    scaler = StandardScaler()
    X_scaled = scaler.fit_transform(X_raw)
    return X_scaled, scaler, features


def compute_optimal_k_metrics(X_scaled: np.ndarray, max_k: int = 8) -> Dict[str, Any]:
    """
    Computes Inertia (Elbow Method) and Silhouette Scores for K = 2 to max_k.
    """
    k_range = list(range(2, max_k + 1))
    inertias = []
    silhouette_scores = []
    
    for k in k_range:
        km = KMeans(n_clusters=k, random_state=config.DEFAULT_RANDOM_STATE, n_init=10)
        labels = km.fit_predict(X_scaled)
        inertias.append(float(km.inertia_))
        sil_sample = min(1500, len(X_scaled))
        silhouette_scores.append(
            round(float(silhouette_score(X_scaled, labels, sample_size=sil_sample, random_state=config.DEFAULT_RANDOM_STATE)), 4)
        )
        
    best_k = k_range[int(np.argmax(silhouette_scores))]
    
    return {
        "k_range": k_range,
        "inertias": inertias,
        "silhouette_scores": silhouette_scores,
        "best_k_silhouette": best_k,
    }


def plot_elbow_and_silhouette(k_metrics: Dict[str, Any]) -> go.Figure:
    """Creates side-by-side or dual-axis plot of Elbow Inertia and Silhouette scores."""
    k_range = k_metrics["k_range"]
    inertias = k_metrics["inertias"]
    silhouettes = k_metrics["silhouette_scores"]
    
    fig = go.Figure()
    
    # Inertia line (left y-axis)
    fig.add_trace(go.Scatter(
        x=k_range,
        y=inertias,
        mode="lines+markers",
        name="Inertia (Elbow Method)",
        line=dict(color=config.THEME_COLORS["primary"], width=2.5),
        marker=dict(size=8)
    ))
    
    # Silhouette line (right y-axis)
    fig.add_trace(go.Scatter(
        x=k_range,
        y=silhouettes,
        mode="lines+markers",
        name="Silhouette Score",
        line=dict(color=config.THEME_COLORS["accent"], width=2.5, dash="dot"),
        marker=dict(size=8),
        yaxis="y2"
    ))
    
    fig.update_layout(
        template="plotly_white",
        title="<b>Optimal Cluster Diagnostics: Elbow Inertia vs Silhouette Score</b>",
        xaxis=dict(title="Number of Clusters (K)", tickmode="linear", tick0=2, dtick=1),
        yaxis=dict(title=dict(text="Within-Cluster Sum of Squares (Inertia)", font=dict(color=config.THEME_COLORS["primary"]))),
        yaxis2=dict(
            title=dict(text="Silhouette Coefficient", font=dict(color=config.THEME_COLORS["accent"])),
            overlaying="y",
            side="right"
        ),
        legend=dict(orientation="h", yanchor="bottom", y=1.05, xanchor="right", x=1)
    )
    return fig


def run_kmeans_clustering(
    df: pd.DataFrame,
    n_clusters: int = 3,
    features: List[str] = None
) -> Tuple[pd.DataFrame, KMeans, pd.DataFrame]:
    """
    Executes K-Means clustering, computes PCA projection for visualization,
    and assigns data-driven descriptive labels based on actual cluster characteristics.
    """
    if features is None or len([f for f in features if f in df.columns]) < 2:
        features = _resolve_numeric_cluster_features(df, features)
        
    clean_df = df[features].dropna().copy()
    if len(clean_df) < n_clusters:
        raise ValueError(f"Insufficient valid rows ({len(clean_df)}) for {n_clusters} clusters.")
    scaler = StandardScaler()
    X_scaled = scaler.fit_transform(clean_df)
    
    km = KMeans(n_clusters=n_clusters, random_state=config.DEFAULT_RANDOM_STATE, n_init=10)
    cluster_labels = km.fit_predict(X_scaled)
    
    clean_df["Cluster"] = cluster_labels
    
    # 2D PCA projection for visualization
    n_comp = min(2, X_scaled.shape[1])
    pca = PCA(n_components=n_comp, random_state=config.DEFAULT_RANDOM_STATE)
    coords_2d = pca.fit_transform(X_scaled)
    clean_df["PCA1"] = coords_2d[:, 0]
    clean_df["PCA2"] = coords_2d[:, 1] if n_comp >= 2 else 0.0
    
    # Also attach primary target metric (G3, Exam_Score, math score, or last numeric col) if present
    target_metric = next((c for c in ["G3", "Exam_Score", "math score", "Cumulative_GPA"] if c in df.columns), features[-1])
    if target_metric in df.columns:
        clean_df[target_metric] = df.loc[clean_df.index, target_metric]
    if "G3" in df.columns:
        clean_df["G3"] = df.loc[clean_df.index, "G3"]
    if "passed" in df.columns:
        clean_df["passed"] = df.loc[clean_df.index, "passed"]
        
    # Generate data-driven profile summary
    profile_df = generate_cluster_profiles(clean_df, n_clusters, target_col=target_metric)
    
    # Map cluster numbers to meaningful data-driven descriptions
    label_map = profile_df.set_index("Cluster")["Assigned Label"].to_dict()
    clean_df["Cluster_Name"] = clean_df["Cluster"].map(label_map)
    
    return clean_df, km, profile_df


def run_hierarchical_clustering(
    df: pd.DataFrame,
    n_clusters: int = 3,
    linkage_method: str = "ward",
    features: List[str] = None
) -> Tuple[pd.DataFrame, AgglomerativeClustering, pd.DataFrame]:
    """
    Executes Hierarchical (Agglomerative) Clustering.
    """
    if features is None or len([f for f in features if f in df.columns]) < 2:
        features = _resolve_numeric_cluster_features(df, features)
        
    clean_df = df[features].dropna().copy()
    if len(clean_df) > 2000:
        clean_df = clean_df.sample(n=2000, random_state=config.DEFAULT_RANDOM_STATE)
    scaler = StandardScaler()
    X_scaled = scaler.fit_transform(clean_df)
    
    hc = AgglomerativeClustering(n_clusters=n_clusters, linkage=linkage_method)
    cluster_labels = hc.fit_predict(X_scaled)
    clean_df["Cluster"] = cluster_labels
    
    # 2D PCA
    n_comp = min(2, X_scaled.shape[1])
    pca = PCA(n_components=n_comp, random_state=config.DEFAULT_RANDOM_STATE)
    coords_2d = pca.fit_transform(X_scaled)
    clean_df["PCA1"] = coords_2d[:, 0]
    clean_df["PCA2"] = coords_2d[:, 1] if n_comp >= 2 else 0.0
    
    target_metric = next((c for c in ["G3", "Exam_Score", "math score", "Cumulative_GPA"] if c in df.columns), features[-1])
    if target_metric in df.columns:
        clean_df[target_metric] = df.loc[clean_df.index, target_metric]
    if "G3" in df.columns:
        clean_df["G3"] = df.loc[clean_df.index, "G3"]
    if "passed" in df.columns:
        clean_df["passed"] = df.loc[clean_df.index, "passed"]
        
    profile_df = generate_cluster_profiles(clean_df, n_clusters, target_col=target_metric)
    label_map = profile_df.set_index("Cluster")["Assigned Label"].to_dict()
    clean_df["Cluster_Name"] = clean_df["Cluster"].map(label_map)
    
    return clean_df, hc, profile_df


def generate_cluster_profiles(clustered_df: pd.DataFrame, n_clusters: int, target_col: str = "G3") -> pd.DataFrame:
    """
    Derives real statistical cluster profiles and maps data-driven descriptive labels.
    Adapts cleanly to UCI (G3) or Kaggle (Exam_Score, math score, etc.) datasets.
    """
    metric_col = target_col if target_col in clustered_df.columns else next(
        (c for c in ["G3", "Exam_Score", "math score", "Cumulative_GPA"] if c in clustered_df.columns),
        None
    )
    study_col = "studytime" if "studytime" in clustered_df.columns else ("Hours_Studied" if "Hours_Studied" in clustered_df.columns else None)
    att_col = "absences" if "absences" in clustered_df.columns else ("Attendance" if "Attendance" in clustered_df.columns else None)
    fail_col = "failures" if "failures" in clustered_df.columns else None
    cutoff = 10.0 if metric_col == "G3" else (65.0 if metric_col in ("Exam_Score", "math score") else float(clustered_df[metric_col].median()) if metric_col else 0.0)

    profiles = []
    
    for c in range(n_clusters):
        sub = clustered_df[clustered_df["Cluster"] == c]
        pct = (len(sub) / max(1, len(clustered_df))) * 100
        
        avg_g3 = float(sub[metric_col].mean()) if metric_col and len(sub) > 0 else 0.0
        avg_study = float(sub[study_col].mean()) if study_col and len(sub) > 0 else 0.0
        avg_fail = float(sub[fail_col].mean()) if fail_col and len(sub) > 0 else 0.0
        avg_abs = float(sub[att_col].mean()) if att_col and len(sub) > 0 else 0.0
        pass_rate = float((sub[metric_col] >= cutoff).mean() * 100) if metric_col and len(sub) > 0 else 0.0
        
        profiles.append({
            "Cluster": c,
            "Students Count": len(sub),
            "Percentage (%)": f"{pct:.1f}%",
            "Avg Final Grade (G3)": round(avg_g3, 2),
            "Pass Rate (%)": f"{pass_rate:.1f}%",
            "Avg Study Time": round(avg_study, 2),
            "Avg Failures": round(avg_fail, 2),
            "Avg Absences": round(avg_abs, 2),
            "_g3": avg_g3,
            "_study": avg_study,
            "_fail": avg_fail,
            "_abs": avg_abs,
        })
        
    prof_df = pd.DataFrame(profiles)
    
    # Assign labels based on relative G3 and failure ranking
    sorted_by_g3 = prof_df.sort_values(by="_g3", ascending=False).index.tolist()
    labels = {}
    if len(sorted_by_g3) == 2:
        labels[sorted_by_g3[0]] = "High Academic Achievers"
        labels[sorted_by_g3[1]] = "Students Requiring Academic Intervention"
    elif len(sorted_by_g3) >= 3:
        labels[sorted_by_g3[0]] = "High Academic Achievers"
        labels[sorted_by_g3[-1]] = "Students Requiring Academic Intervention"
        for idx in sorted_by_g3[1:-1]:
            labels[idx] = "Moderate Performance / Regular Progress"
            
    prof_df["Assigned Label"] = [labels.get(i, f"Cluster {row['Cluster']}") for i, row in prof_df.iterrows()]
    return prof_df.drop(columns=["_g3", "_study", "_fail", "_abs"])


def plot_cluster_pca_scatter(clustered_df: pd.DataFrame) -> go.Figure:
    """Visualizes 2D PCA projection of student clusters."""
    fig = px.scatter(
        clustered_df,
        x="PCA1",
        y="PCA2",
        color="Cluster_Name",
        hover_data=["G3", "studytime", "absences", "failures"] if "G3" in clustered_df.columns else None,
        labels={"Cluster_Name": "Behavioral Profile"},
        opacity=0.85,
        color_discrete_sequence=[
            config.THEME_COLORS["primary"],
            config.THEME_COLORS["accent"],
            config.THEME_COLORS["danger"],
            config.THEME_COLORS["warning"]
        ]
    )
    return apply_academic_styling(
        fig,
        title="Student Behavioral Profiles (2D PCA Cluster Projection)",
        x_label="Principal Component 1 (Academic Variance)",
        y_label="Principal Component 2 (Behavioral Variance)"
    )


def generate_dendrogram_figure(df: pd.DataFrame, sample_size: int = 60, features: List[str] = None) -> bytes:
    """Generates PNG bytes of hierarchical clustering dendrogram via Scipy."""
    features = _resolve_numeric_cluster_features(df, features)
    clean_sub = df[features].dropna()
    sample_df = clean_sub.sample(n=min(sample_size, len(clean_sub)), random_state=config.DEFAULT_RANDOM_STATE)
    scaler = StandardScaler()
    X_scaled = scaler.fit_transform(sample_df)
    
    linked = linkage(X_scaled, method="ward")
    
    fig = Figure(figsize=(10, 5))
    ax = fig.add_subplot(111)
    dendrogram(
        linked,
        orientation="top",
        distance_sort="descending",
        show_leaf_counts=True,
        ax=ax,
    )
    ax.set_title("Hierarchical Clustering Dendrogram (Ward Linkage)", fontsize=12, fontweight="bold")
    ax.set_xlabel("Sample Student Index", fontsize=10)
    ax.set_ylabel("Ward Euclidean Distance", fontsize=10)
    ax.grid(axis="y", linestyle="--", alpha=0.5)
    fig.tight_layout()

    FigureCanvasAgg(fig)
    buf = io.BytesIO()
    fig.savefig(buf, format="png", dpi=150)
    buf.seek(0)
    return buf.getvalue()
