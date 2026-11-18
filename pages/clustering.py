"""
Page 8: Student Clustering (Unsupervised Learning)
Implements K-Means and Hierarchical Clustering with Elbow Inertia, Silhouette scores, Dendrograms, and profiling.
"""
import streamlit as st
import pandas as pd
import numpy as np
import config
from modules.clustering import (
    prepare_clustering_data,
    compute_optimal_k_metrics,
    plot_elbow_and_silhouette,
    run_kmeans_clustering,
    run_hierarchical_clustering,
    plot_cluster_pca_scatter,
    generate_dendrogram_figure,
    DEFAULT_CLUSTER_FEATURES
)


def render():
    st.title("🧩 Module 8: Student Clustering (Unsupervised Learning)")
    st.markdown(
        "Discover latent behavioral and academic student segments without ground-truth labels. "
        "Evaluate **K-Means Clustering** and **Hierarchical Agglomerative Clustering** with "
        "Elbow inertia curves, Silhouette scores, and Dendrogram analysis."
    )
    
    df = st.session_state.get("active_df")
    dataset_name = st.session_state.get("active_dataset_name", "Mathematics")
    
    if df is None:
        st.warning("Please select a dataset from Dataset Management.")
        return
        
    tab_diagnostics, tab_kmeans, tab_hierarchical = st.tabs([
        "📈 Optimal Cluster Diagnostics (Elbow & Silhouette)",
        "🎯 K-Means Clustering & Behavioral Profiles",
        "🌳 Hierarchical Clustering & Dendrogram"
    ])
    
    # TAB 1: OPTIMAL K DIAGNOSTICS
    with tab_diagnostics:
        st.markdown("### 📈 Optimal K Diagnostics")
        st.markdown(
            "Determine the natural number of behavioral clusters $K$ using the **Elbow Method** "
            "(Within-Cluster Sum of Squares / Inertia) and the **Silhouette Coefficient** (cohesion vs separation)."
        )
        
        num_candidates = [f for f in DEFAULT_CLUSTER_FEATURES if f in df.columns]
        sel_features = st.multiselect(
            "Select Features for Clustering Diagnosis:",
            options=num_candidates,
            default=num_candidates
        )
        
        if sel_features:
            X_scaled, _, _ = prepare_clustering_data(df, sel_features)
            k_metrics = compute_optimal_k_metrics(X_scaled, max_k=8)
            
            st.plotly_chart(plot_elbow_and_silhouette(k_metrics), use_container_width=True)
            
            st.success(
                f"💡 **Silhouette Score Optimal K:** The highest silhouette score was achieved at "
                f"**K = {k_metrics['best_k_silhouette']}** (Coefficient: **{max(k_metrics['silhouette_scores']):.3f}**)."
            )
            
    # TAB 2: K-MEANS
    with tab_kmeans:
        st.markdown("### 🎯 K-Means Clustering & Student Segment Profiles")
        
        c_k, c_feat = st.columns([1, 2])
        with c_k:
            n_clusters = st.slider("Select Number of Clusters (K):", 2, 6, 3)
        with c_feat:
            st.info(f"Features: `{', '.join(sel_features[:6])}...`")
            
        with st.spinner("Fitting K-Means model and generating PCA projection..."):
            clustered_df, km_model, profile_df = run_kmeans_clustering(
                df=df,
                n_clusters=n_clusters,
                features=sel_features
            )
            st.session_state["kmeans_profiles"] = profile_df
            
        st.markdown("#### 📋 Data-Driven Cluster Profile Characteristics")
        st.dataframe(profile_df, use_container_width=True)
        
        st.plotly_chart(plot_cluster_pca_scatter(clustered_df), use_container_width=True)
        
        st.markdown(
            """
            > [!NOTE]
            > **Academic Caution on Unsupervised Labels:**
            > Cluster labels (e.g. *Students Requiring Academic Intervention*) are data-driven descriptive summaries 
            > of empirical cluster centroids (low average G3, higher absences). They represent descriptive groupings, 
            > NOT deterministic ground-truth risk categories.
            """
        )
        
    # TAB 3: HIERARCHICAL CLUSTERING & DENDROGRAM
    with tab_hierarchical:
        st.markdown("### 🌳 Hierarchical Agglomerative Clustering & Dendrogram")
        st.markdown(
            "Examine bottom-up hierarchical cluster agglomeration using **Ward's Minimum Variance Linkage** "
            "over standardized student attributes."
        )
        
        c_link, c_sample = st.columns(2)
        with c_link:
            linkage_choice = st.selectbox("Linkage Metric:", ["ward", "complete", "average"])
        with c_sample:
            sample_size = st.slider("Dendrogram Sample Size (for visual clarity):", 20, 100, 50)
            
        with st.spinner("Rendering Dendrogram and Agglomerative hierarchy..."):
            dendro_bytes = generate_dendrogram_figure(df, sample_size=sample_size, features=sel_features)
            st.image(dendro_bytes, caption="Hierarchical Agglomerative Dendrogram (Ward Linkage)", use_container_width=True)
            
        h_df, _, h_prof = run_hierarchical_clustering(
            df=df,
            n_clusters=n_clusters,
            linkage_method=linkage_choice,
            features=sel_features
        )
        st.markdown("#### 📋 Hierarchical Cluster Profiles")
        st.dataframe(h_prof, use_container_width=True)
