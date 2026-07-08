/* global cytoscape */
(async function () {
  const res = await fetch("/graph.json");
  const graph = await res.json();

  // Stable color per top-level directory group.
  const palette = [
    "#58a6ff", "#7ee787", "#f778ba", "#ffa657", "#a5d6ff",
    "#d2a8ff", "#ff7b72", "#79c0ff", "#56d364", "#e3b341",
  ];
  const groups = [...new Set(graph.nodes.map((n) => n.group))].sort();
  const groupColor = {};
  groups.forEach((g, i) => (groupColor[g] = palette[i % palette.length]));

  // Degree lookups for node sizing and the detail panel.
  const indeg = {};
  const outdeg = {};
  for (const n of graph.nodes) {
    indeg[n.id] = 0;
    outdeg[n.id] = 0;
  }
  for (const e of graph.edges) {
    if (outdeg[e.source] !== undefined) outdeg[e.source]++;
    if (indeg[e.target] !== undefined) indeg[e.target]++;
  }
  const nodeById = Object.fromEntries(graph.nodes.map((n) => [n.id, n]));

  const maxLoc = Math.max(1, ...graph.nodes.map((n) => n.loc));
  const sizeFor = (loc) => 14 + 46 * Math.sqrt(loc / maxLoc);

  const elements = [
    ...graph.nodes.map((n) => ({
      data: {
        id: n.id,
        label: n.label,
        color: groupColor[n.group],
        size: sizeFor(n.loc),
      },
    })),
    ...graph.edges.map((e) => ({
      data: { id: e.id, source: e.source, target: e.target, kind: e.kind },
    })),
  ];

  const cy = cytoscape({
    container: document.getElementById("cy"),
    elements,
    minZoom: 0.08,
    maxZoom: 3,
    style: [
      {
        selector: "node",
        style: {
          "background-color": "data(color)",
          width: "data(size)",
          height: "data(size)",
          label: "data(label)",
          color: "#c9d1d9",
          "font-size": 9,
          "text-valign": "bottom",
          "text-margin-y": 3,
          "min-zoomed-font-size": 8,
          "border-width": 0,
        },
      },
      {
        selector: "edge",
        style: {
          width: 1,
          "line-color": "#30363d",
          "target-arrow-color": "#30363d",
          "target-arrow-shape": "triangle",
          "arrow-scale": 0.7,
          "curve-style": "straight",
          opacity: 0.55,
        },
      },
      {
        selector: "edge[kind = 'reexport']",
        style: { "line-style": "dashed" },
      },
      { selector: ".faded", style: { opacity: 0.06, "text-opacity": 0.06 } },
      {
        selector: ".highlight",
        style: { "border-width": 3, "border-color": "#ffffff" },
      },
      {
        selector: "edge.highlight",
        style: { "line-color": "#58a6ff", "target-arrow-color": "#58a6ff", opacity: 1, width: 2 },
      },
    ],
    layout: {
      name: "cose",
      animate: false,
      nodeRepulsion: 8000,
      idealEdgeLength: 90,
      componentSpacing: 90,
      nestingFactor: 0.8,
      gravity: 0.3,
    },
  });

  // Stats header.
  document.getElementById("stats").innerHTML =
    `<b>${graph.stats.files}</b> files · <b>${graph.stats.edges}</b> deps · ` +
    `<b>${graph.stats.loc.toLocaleString()}</b> lines`;

  // Detail panel.
  const panel = document.getElementById("panel");
  const panelBody = document.getElementById("panel-body");
  document.getElementById("panel-close").onclick = () => {
    panel.classList.add("hidden");
    clearHighlight();
  };

  function showNode(n) {
    const exportsHtml = n.exports.length
      ? `<div class="exports">${n.exports
          .map((e) => `<code>${escapeHtml(e)}</code>`)
          .join("")}</div>`
      : `<div class="empty">No exported symbols.</div>`;
    panelBody.innerHTML = `
      <h2>${escapeHtml(n.label)}</h2>
      <div class="dir">${escapeHtml(n.path)}</div>
      <div class="metrics">
        <div class="metric"><div class="n">${n.loc}</div><div class="k">lines</div></div>
        <div class="metric"><div class="n">${indeg[n.id]}</div><div class="k">used by</div></div>
        <div class="metric"><div class="n">${outdeg[n.id]}</div><div class="k">imports</div></div>
      </div>
      <div class="section-title">Exports (${n.exports.length})</div>
      ${exportsHtml}
    `;
    panel.classList.remove("hidden");
  }

  function clearHighlight() {
    cy.elements().removeClass("faded highlight");
  }

  cy.on("tap", "node", (evt) => {
    const node = evt.target;
    const n = nodeById[node.id()];
    showNode(n);
    clearHighlight();
    const neighborhood = node.closedNeighborhood();
    cy.elements().addClass("faded");
    neighborhood.removeClass("faded").addClass("highlight");
  });

  cy.on("tap", (evt) => {
    if (evt.target === cy) {
      panel.classList.add("hidden");
      clearHighlight();
    }
  });

  // Search filter.
  const search = document.getElementById("search");
  search.addEventListener("input", () => {
    const q = search.value.trim().toLowerCase();
    if (!q) {
      clearHighlight();
      return;
    }
    cy.batch(() => {
      cy.nodes().forEach((node) => {
        const n = nodeById[node.id()];
        const hit = n.path.toLowerCase().includes(q);
        node.toggleClass("faded", !hit);
        node.toggleClass("highlight", hit);
      });
      cy.edges().addClass("faded");
    });
  });

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])
    );
  }

  // Onboarding hint.
  const hint = document.createElement("div");
  hint.id = "hint";
  hint.textContent = "Click a file to see what it imports and who depends on it";
  document.getElementById("stage").appendChild(hint);
  setTimeout(() => hint.remove(), 6000);
})();
