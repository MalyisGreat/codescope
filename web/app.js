/* global cytoscape */
(async function () {
  const payload = await (await fetch("/graph.json")).json();

  const dirPalette = [
    "#58a6ff", "#7ee787", "#f778ba", "#ffa657", "#a5d6ff",
    "#d2a8ff", "#ff7b72", "#79c0ff", "#56d364", "#e3b341",
  ];
  const kindColor = {
    function: "#58a6ff",
    method: "#7ee787",
    class: "#ffa657",
    variable: "#d2a8ff",
  };
  const kindShape = {
    function: "ellipse",
    method: "ellipse",
    class: "round-rectangle",
    variable: "diamond",
  };

  // Assign a stable color per top-level directory (used in Files view).
  const groups = [...new Set(payload.files.nodes.map((n) => n.group))].sort();
  const groupColor = {};
  groups.forEach((g, i) => (groupColor[g] = dirPalette[i % dirPalette.length]));

  const cy = cytoscape({
    container: document.getElementById("cy"),
    minZoom: 0.05,
    maxZoom: 3,
    style: [
      {
        selector: "node",
        style: {
          "background-color": "data(color)",
          shape: "data(shape)",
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
          opacity: 0.5,
        },
      },
      { selector: "edge[kind = 'reexport']", style: { "line-style": "dashed" } },
      { selector: "edge[kind = 'new']", style: { "line-color": "#ffa657", "target-arrow-color": "#ffa657" } },
      { selector: ".faded", style: { opacity: 0.05, "text-opacity": 0.05 } },
      { selector: "node.highlight", style: { "border-width": 3, "border-color": "#ffffff" } },
      {
        selector: "edge.highlight",
        style: { "line-color": "#58a6ff", "target-arrow-color": "#58a6ff", opacity: 1, width: 2 },
      },
    ],
  });

  const stats = document.getElementById("stats");
  const search = document.getElementById("search");
  const panel = document.getElementById("panel");
  const panelBody = document.getElementById("panel-body");
  document.getElementById("panel-close").onclick = () => {
    panel.classList.add("hidden");
    clearHighlight();
  };

  let view = "files";
  let nodeById = {};
  let indeg = {};
  let outdeg = {};

  function loadView(next) {
    view = next;
    const sub = payload[view];
    nodeById = Object.fromEntries(sub.nodes.map((n) => [n.id, n]));

    indeg = {};
    outdeg = {};
    for (const n of sub.nodes) {
      indeg[n.id] = 0;
      outdeg[n.id] = 0;
    }
    for (const e of sub.edges) {
      if (outdeg[e.source] !== undefined) outdeg[e.source]++;
      if (indeg[e.target] !== undefined) indeg[e.target]++;
    }

    const maxLoc = Math.max(1, ...sub.nodes.map((n) => n.loc || 1));
    const sizeFor = (loc) => 12 + 44 * Math.sqrt((loc || 1) / maxLoc);

    const elements = [
      ...sub.nodes.map((n) => ({
        data: {
          id: n.id,
          label: n.label,
          color: view === "files" ? groupColor[n.group] : kindColor[n.kind],
          shape: view === "files" ? "ellipse" : kindShape[n.kind],
          size: sizeFor(n.loc),
        },
      })),
      ...sub.edges.map((e) => ({
        data: { id: e.id, source: e.source, target: e.target, kind: e.kind },
      })),
    ];

    cy.elements().remove();
    cy.add(elements);
    cy.layout({
      name: "cose",
      animate: false,
      nodeRepulsion: 7000,
      idealEdgeLength: 80,
      componentSpacing: 90,
      gravity: 0.3,
    }).run();
    cy.fit(undefined, 40);

    if (view === "files") {
      stats.innerHTML =
        `<b>${payload.stats.files}</b> files · <b>${payload.stats.fileEdges}</b> deps · ` +
        `<b>${payload.stats.loc.toLocaleString()}</b> lines`;
    } else {
      stats.innerHTML =
        `<b>${payload.stats.symbols}</b> symbols · <b>${payload.stats.calls}</b> calls`;
    }
    search.value = "";
    renderLegend();
  }

  function clearHighlight() {
    cy.elements().removeClass("faded highlight");
  }

  function showDetail(n) {
    if (view === "files") {
      const ex = n.exports.length
        ? `<div class="exports">${n.exports.map((e) => `<code>${esc(e)}</code>`).join("")}</div>`
        : `<div class="empty">No exported symbols.</div>`;
      panelBody.innerHTML = `
        <h2>${esc(n.label)}</h2>
        <div class="dir">${esc(n.path)}</div>
        <div class="metrics">
          <div class="metric"><div class="n">${n.loc}</div><div class="k">lines</div></div>
          <div class="metric"><div class="n">${indeg[n.id]}</div><div class="k">used by</div></div>
          <div class="metric"><div class="n">${outdeg[n.id]}</div><div class="k">imports</div></div>
        </div>
        <div class="section-title">Exports (${n.exports.length})</div>${ex}`;
    } else {
      panelBody.innerHTML = `
        <h2>${esc(n.label)} <span class="badge ${n.kind}">${n.kind}</span></h2>
        <div class="dir">${esc(n.file)}:${n.line}${n.exported ? " · exported" : ""}</div>
        <div class="metrics">
          <div class="metric"><div class="n">${n.loc}</div><div class="k">lines</div></div>
          <div class="metric"><div class="n">${indeg[n.id]}</div><div class="k">called by</div></div>
          <div class="metric"><div class="n">${outdeg[n.id]}</div><div class="k">calls</div></div>
        </div>`;
    }
    panel.classList.remove("hidden");
  }

  cy.on("tap", "node", (evt) => {
    const node = evt.target;
    showDetail(nodeById[node.id()]);
    clearHighlight();
    cy.elements().addClass("faded");
    node.closedNeighborhood().removeClass("faded").addClass("highlight");
  });

  cy.on("tap", (evt) => {
    if (evt.target === cy) {
      panel.classList.add("hidden");
      clearHighlight();
    }
  });

  search.addEventListener("input", () => {
    const q = search.value.trim().toLowerCase();
    if (!q) {
      clearHighlight();
      return;
    }
    cy.batch(() => {
      cy.nodes().forEach((node) => {
        const n = nodeById[node.id()];
        const hay = (view === "files" ? n.path : n.label + " " + n.file).toLowerCase();
        const hit = hay.includes(q);
        node.toggleClass("faded", !hit);
        node.toggleClass("highlight", hit);
      });
      cy.edges().addClass("faded");
    });
  });

  // View toggle.
  document.querySelectorAll("#toggle button").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (btn.classList.contains("active")) return;
      document.querySelectorAll("#toggle button").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      panel.classList.add("hidden");
      loadView(btn.dataset.view);
    });
  });

  // Legend (only meaningful in Symbols view).
  let legendEl;
  function renderLegend() {
    if (legendEl) legendEl.remove();
    if (view !== "symbols") return;
    legendEl = document.createElement("div");
    legendEl.id = "legend";
    legendEl.innerHTML = Object.entries(kindColor)
      .map(([k, c]) => `<span><i style="background:${c}"></i>${k}</span>`)
      .join("");
    document.getElementById("stage").appendChild(legendEl);
  }

  function esc(s) {
    return String(s).replace(/[&<>"']/g, (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])
    );
  }

  loadView("files");

  const hint = document.createElement("div");
  hint.id = "hint";
  hint.textContent = "Toggle Files / Symbols · click a node to trace its dependencies";
  document.getElementById("stage").appendChild(hint);
  setTimeout(() => hint.remove(), 6000);
})();
