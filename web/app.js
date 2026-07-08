/* global cytoscape, cytoscapeFcose */
(async function () {
  const payload = await (await fetch("/graph.json")).json();
  const root = payload.root;

  // ---- theme ---------------------------------------------------------
  const THEME_KEY = "codescope-theme";
  const themeIcon = document.querySelector("#btn-theme span");
  const savedTheme = localStorage.getItem(THEME_KEY);
  if (savedTheme) document.documentElement.setAttribute("data-theme", savedTheme);

  const cssVar = (n) =>
    getComputedStyle(document.documentElement).getPropertyValue(n).trim();
  const currentTheme = () =>
    document.documentElement.getAttribute("data-theme") ||
    (matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark");
  function syncThemeIcon() {
    themeIcon.textContent = currentTheme() === "dark" ? "🌙" : "☀️";
  }
  syncThemeIcon();

  // ---- colors --------------------------------------------------------
  const dirPalette = [
    "#3b82f6", "#22c55e", "#ec4899", "#f59e0b", "#06b6d4",
    "#a855f7", "#ef4444", "#14b8a6", "#84cc16", "#eab308",
  ];
  const kindColor = {
    function: "#3b82f6",
    method: "#22c55e",
    class: "#f59e0b",
    variable: "#a855f7",
  };
  const kindShape = {
    function: "ellipse",
    method: "ellipse",
    class: "round-rectangle",
    variable: "diamond",
  };
  const groups = [...new Set(payload.files.nodes.map((n) => n.group))].sort();
  const groupColor = {};
  groups.forEach((g, i) => (groupColor[g] = dirPalette[i % dirPalette.length]));

  // ---- layout engine (fcose if available, else cose) -----------------
  let layoutName = "cose";
  try {
    if (window.cytoscapeFcose) {
      cytoscape.use(window.cytoscapeFcose);
      layoutName = "fcose";
    }
  } catch (_) {
    /* fall back to cose */
  }
  const layoutOptions = () =>
    layoutName === "fcose"
      ? { name: "fcose", animate: false, quality: "default", nodeSeparation: 90, idealEdgeLength: 90, nodeRepulsion: 6000 }
      : { name: "cose", animate: false, nodeRepulsion: 7000, idealEdgeLength: 80, gravity: 0.3 };

  function buildStyle() {
    const edge = cssVar("--edge") || "#30363d";
    const danger = cssVar("--danger") || "#ff7b72";
    const label = cssVar("--text") || "#c9d1d9";
    const accent = cssVar("--accent") || "#58a6ff";
    return [
      {
        selector: "node",
        style: {
          "background-color": "data(color)",
          shape: "data(shape)",
          width: "data(size)",
          height: "data(size)",
          label: "data(label)",
          color: label,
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
          "line-color": edge,
          "target-arrow-color": edge,
          "target-arrow-shape": "triangle",
          "arrow-scale": 0.7,
          "curve-style": "straight",
          opacity: 0.55,
        },
      },
      { selector: "edge[kind = 'reexport']", style: { "line-style": "dashed" } },
      { selector: ".faded", style: { opacity: 0.05, "text-opacity": 0.05 } },
      { selector: "node.highlight", style: { "border-width": 3, "border-color": accent } },
      {
        selector: "edge.highlight",
        style: { "line-color": accent, "target-arrow-color": accent, opacity: 1, width: 2 },
      },
      { selector: "node.cycle", style: { "border-width": 3, "border-color": danger } },
      {
        selector: "edge.cycle",
        style: { "line-color": danger, "target-arrow-color": danger, opacity: 1, width: 2 },
      },
    ];
  }

  const cy = cytoscape({
    container: document.getElementById("cy"),
    minZoom: 0.05,
    maxZoom: 3,
    style: buildStyle(),
  });

  // ---- DOM refs ------------------------------------------------------
  const stats = document.getElementById("stats");
  const search = document.getElementById("search");
  const panel = document.getElementById("panel");
  const panelBody = document.getElementById("panel-body");
  const list = document.getElementById("node-list");
  const sidebarTitle = document.getElementById("sidebar-title");
  const sidebarCount = document.getElementById("sidebar-count");
  const loading = document.getElementById("loading");
  const banner = document.getElementById("banner");
  const btnCycles = document.getElementById("btn-cycles");

  let view = "files";
  let nodeById = {};
  let indeg = {};
  let outdeg = {};
  let cyclesOn = false;

  // ---- view loading --------------------------------------------------
  function loadView(next) {
    view = next;
    cyclesOn = false;
    btnCycles.setAttribute("aria-pressed", "false");
    banner.classList.add("hidden");
    const sub = payload[view];
    nodeById = Object.fromEntries(sub.nodes.map((n) => [n.id, n]));

    indeg = {};
    outdeg = {};
    sub.nodes.forEach((n) => ((indeg[n.id] = 0), (outdeg[n.id] = 0)));
    sub.edges.forEach((e) => {
      if (outdeg[e.source] !== undefined) outdeg[e.source]++;
      if (indeg[e.target] !== undefined) indeg[e.target]++;
    });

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

    loading.classList.remove("hidden");
    cy.elements().remove();
    cy.add(elements);
    const layout = cy.layout(layoutOptions());
    layout.one("layoutstop", () => {
      cy.fit(undefined, 40);
      loading.classList.add("hidden");
    });
    layout.run();
    // Safety: never leave the overlay up if layoutstop doesn't fire.
    setTimeout(() => loading.classList.add("hidden"), 4000);

    stats.innerHTML =
      view === "files"
        ? `<b>${payload.stats.files}</b> files · <b>${payload.stats.fileEdges}</b> deps · <b>${payload.stats.loc.toLocaleString()}</b> lines`
        : `<b>${payload.stats.symbols}</b> symbols · <b>${payload.stats.calls}</b> calls`;

    sidebarTitle.textContent = view === "files" ? "Files" : "Symbols";
    search.value = "";
    buildList(sub.nodes);
    renderLegend();
    clearHighlight();
  }

  // ---- sidebar list --------------------------------------------------
  function buildList(nodes) {
    const sorted = [...nodes].sort((a, b) =>
      (view === "files" ? a.path : a.label).localeCompare(view === "files" ? b.path : b.label)
    );
    list.innerHTML = "";
    for (const n of sorted) {
      const li = document.createElement("li");
      li.setAttribute("role", "option");
      li.setAttribute("aria-selected", "false");
      li.dataset.id = n.id;
      li.title = view === "files" ? n.path : `${n.label}  (${n.file}:${n.line})`;
      const color = view === "files" ? groupColor[n.group] : kindColor[n.kind];
      li.innerHTML =
        `<span class="dot" style="background:${color}"></span>` +
        `<span class="name">${esc(n.label)}</span>` +
        `<span class="sub">${indeg[n.id]}</span>`;
      li.addEventListener("click", () => selectNode(n.id, true));
      list.appendChild(li);
    }
    sidebarCount.textContent = sorted.length;
  }

  function visibleItems() {
    return [...list.querySelectorAll("li")].filter((li) => li.style.display !== "none");
  }

  // ---- selection & highlight ----------------------------------------
  function clearHighlight() {
    cy.elements().removeClass("faded highlight");
    list.querySelectorAll("li[aria-selected='true']").forEach((li) => {
      li.setAttribute("aria-selected", "false");
      li.classList.remove("sel");
    });
  }

  function selectNode(id, center) {
    const n = nodeById[id];
    if (!n) return;
    showDetail(n);

    if (!cyclesOn) {
      cy.elements().removeClass("faded highlight");
      const node = cy.getElementById(id);
      cy.elements().addClass("faded");
      node.closedNeighborhood().removeClass("faded").addClass("highlight");
      if (center) cy.animate({ center: { eles: node }, zoom: Math.max(cy.zoom(), 0.8) }, { duration: 250 });
    }

    list.querySelectorAll("li[aria-selected='true']").forEach((li) => {
      li.setAttribute("aria-selected", "false");
      li.classList.remove("sel");
    });
    const li = list.querySelector(`li[data-id="${cssEsc(id)}"]`);
    if (li) {
      li.setAttribute("aria-selected", "true");
      li.classList.add("sel");
      li.scrollIntoView({ block: "nearest" });
    }
  }

  function editorLink(file, line) {
    return `vscode://file/${root}/${file}:${line || 1}`;
  }

  function showDetail(n) {
    if (view === "files") {
      const ex = n.exports.length
        ? `<div class="exports">${n.exports.map((e) => `<code>${esc(e)}</code>`).join("")}</div>`
        : `<div class="empty">No exported symbols.</div>`;
      panelBody.innerHTML = `
        <h2>${esc(n.label)}</h2>
        <div class="dir">${esc(n.path)}</div>
        <a class="open-editor" href="${editorLink(n.path, 1)}">Open in VS Code ↗</a>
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
        <a class="open-editor" href="${editorLink(n.file, n.line)}">Open in VS Code ↗</a>
        <div class="metrics">
          <div class="metric"><div class="n">${n.loc}</div><div class="k">lines</div></div>
          <div class="metric"><div class="n">${indeg[n.id]}</div><div class="k">called by</div></div>
          <div class="metric"><div class="n">${outdeg[n.id]}</div><div class="k">calls</div></div>
        </div>`;
    }
    panel.classList.remove("hidden");
  }

  // ---- cycle detection (iterative Tarjan SCC) -----------------------
  function findCycleMembers() {
    const sub = payload[view];
    const adj = {};
    sub.nodes.forEach((n) => (adj[n.id] = []));
    sub.edges.forEach((e) => {
      if (adj[e.source]) adj[e.source].push(e.target);
    });

    let idx = 0;
    const index = {};
    const low = {};
    const onStack = {};
    const stack = [];
    const inCycle = new Set();

    function strongconnect(v0) {
      const work = [[v0, 0]];
      while (work.length) {
        const frame = work[work.length - 1];
        const node = frame[0];
        if (frame[1] === 0) {
          index[node] = low[node] = idx++;
          stack.push(node);
          onStack[node] = true;
        }
        let recursed = false;
        const neighbors = adj[node];
        for (let i = frame[1]; i < neighbors.length; i++) {
          const w = neighbors[i];
          if (index[w] === undefined) {
            frame[1] = i + 1;
            work.push([w, 0]);
            recursed = true;
            break;
          } else if (onStack[w]) {
            low[node] = Math.min(low[node], index[w]);
          }
        }
        if (recursed) continue;
        if (low[node] === index[node]) {
          const comp = [];
          let w;
          do {
            w = stack.pop();
            onStack[w] = false;
            comp.push(w);
          } while (w !== node);
          if (comp.length > 1) comp.forEach((c) => inCycle.add(c));
        }
        work.pop();
        if (work.length) {
          const parent = work[work.length - 1][0];
          low[parent] = Math.min(low[parent], low[node]);
        }
      }
    }

    sub.nodes.forEach((n) => {
      if (index[n.id] === undefined) strongconnect(n.id);
    });
    return inCycle;
  }

  function toggleCycles() {
    cyclesOn = !cyclesOn;
    btnCycles.setAttribute("aria-pressed", String(cyclesOn));
    cy.elements().removeClass("cycle faded highlight");
    if (!cyclesOn) {
      showBanner("");
      return;
    }
    const members = findCycleMembers();
    if (members.size === 0) {
      showBanner("✓ No circular dependencies found");
      cyclesOn = false;
      btnCycles.setAttribute("aria-pressed", "false");
      return;
    }
    cy.batch(() => {
      cy.elements().addClass("faded");
      cy.nodes().forEach((node) => {
        if (members.has(node.id())) node.removeClass("faded").addClass("cycle");
      });
      cy.edges().forEach((edge) => {
        if (members.has(edge.source().id()) && members.has(edge.target().id())) {
          edge.removeClass("faded").addClass("cycle");
        }
      });
    });
    showBanner(`⚠ ${members.size} ${view === "files" ? "files" : "symbols"} in circular dependencies`);
  }

  let bannerTimer;
  function showBanner(msg) {
    clearTimeout(bannerTimer);
    if (!msg) {
      banner.classList.add("hidden");
      return;
    }
    banner.textContent = msg;
    banner.classList.remove("hidden");
    if (msg.startsWith("✓")) bannerTimer = setTimeout(() => banner.classList.add("hidden"), 3000);
  }

  // ---- search --------------------------------------------------------
  search.addEventListener("input", () => {
    const q = search.value.trim().toLowerCase();
    list.querySelectorAll("li").forEach((li) => {
      const n = nodeById[li.dataset.id];
      const hay = (view === "files" ? n.path : n.label + " " + n.file).toLowerCase();
      li.style.display = !q || hay.includes(q) ? "" : "none";
    });
    if (cyclesOn) return;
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

  // ---- events --------------------------------------------------------
  cy.on("tap", "node", (e) => selectNode(e.target.id(), false));
  cy.on("tap", (e) => {
    if (e.target === cy && !cyclesOn) {
      panel.classList.add("hidden");
      clearHighlight();
    }
  });

  document.getElementById("panel-close").onclick = () => {
    panel.classList.add("hidden");
    if (!cyclesOn) clearHighlight();
  };

  document.querySelectorAll("#toggle button").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (btn.classList.contains("active")) return;
      document.querySelectorAll("#toggle button").forEach((b) => {
        b.classList.remove("active");
        b.setAttribute("aria-pressed", "false");
      });
      btn.classList.add("active");
      btn.setAttribute("aria-pressed", "true");
      panel.classList.add("hidden");
      loadView(btn.dataset.view);
    });
  });

  btnCycles.addEventListener("click", toggleCycles);
  document.getElementById("btn-fit").addEventListener("click", () => cy.fit(undefined, 40));
  document.getElementById("btn-theme").addEventListener("click", () => {
    const next = currentTheme() === "dark" ? "light" : "dark";
    document.documentElement.setAttribute("data-theme", next);
    localStorage.setItem(THEME_KEY, next);
    syncThemeIcon();
    cy.style(buildStyle()).update();
  });

  // ---- keyboard ------------------------------------------------------
  let focusIdx = -1;
  list.addEventListener("keydown", (e) => {
    const items = visibleItems();
    if (!items.length) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      focusIdx += e.key === "ArrowDown" ? 1 : -1;
      focusIdx = Math.max(0, Math.min(items.length - 1, focusIdx));
      selectNode(items[focusIdx].dataset.id, true);
    } else if (e.key === "Enter" && focusIdx >= 0 && focusIdx < items.length) {
      selectNode(items[focusIdx].dataset.id, true);
    }
  });

  document.addEventListener("keydown", (e) => {
    if (e.target.tagName === "INPUT") {
      if (e.key === "Escape") e.target.blur();
      return;
    }
    if (e.key === "/") {
      e.preventDefault();
      search.focus();
    } else if (e.key === "f" || e.key === "F") {
      cy.fit(undefined, 40);
    } else if (e.key === "Escape") {
      panel.classList.add("hidden");
      if (!cyclesOn) clearHighlight();
    }
  });

  // ---- legend & hint -------------------------------------------------
  let legendEl;
  function renderLegend() {
    if (legendEl) legendEl.remove();
    if (view !== "symbols") return;
    legendEl = document.createElement("div");
    legendEl.id = "legend";
    legendEl.innerHTML = Object.entries(kindColor)
      .map(([k, c]) => `<span><i style="background:${c}"></i>${k}</span>`)
      .join("");
    document.getElementById("graph-wrap").appendChild(legendEl);
  }

  function esc(s) {
    return String(s).replace(/[&<>"']/g, (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])
    );
  }
  function cssEsc(s) {
    return window.CSS && CSS.escape ? CSS.escape(s) : String(s).replace(/["\\]/g, "\\$&");
  }

  // ---- go ------------------------------------------------------------
  loadView("files");

  const hint = document.createElement("div");
  hint.id = "hint";
  hint.textContent = "Pick from the list or click a node · press / to search, F to fit";
  document.getElementById("graph-wrap").appendChild(hint);
  setTimeout(() => hint.remove(), 6000);
})();
