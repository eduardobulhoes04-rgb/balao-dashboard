// =====================================================================
//  CONFIGURAÇÃO
// =====================================================================
const COLUNAS = ["reinicio","tempo_s","temp_pt100_C","temp_bme_C","pressao_hPa",
                 "altitude_m","umidade_pct","luz_bruta","luz_pct","falha_pt100"];
const COR = {
  altitude: "#2563eb", pt100: "#dc2626", bme: "#f59e0b", pressao: "#7c3aed",
  umidade: "#0d9488", luz: "#eab308", ok: "#16a34a", alerta: "#f59e0b", erro: "#dc2626"
};
d3.formatDefaultLocale({ decimal: ",", thousands: ".", grouping: [3], currency: ["R$", ""] });
// Cores do MAPA DE CALOR. A escala é RELATIVA a cada indicador:
// o menor valor medido recebe a cor "claro" e o maior recebe a cor "escuro",
// então mesmo uma variação pequena aparece bem destacada.
const N_INTERVALOS_CALOR = 5;   // quantidade de colunas (intervalos de tempo)
const ESCALAS_CALOR = [
  { chave: "altitude", nome: "Altitude",     unidade: "m",   claro: "#dbeafe", escuro: "#1e3a8a" },
  { chave: "pt100",    nome: "Temp. PT100",  unidade: "°C",  claro: "#fee2e2", escuro: "#991b1b" },
  { chave: "bme",      nome: "Temp. BME280", unidade: "°C",  claro: "#ffedd5", escuro: "#9a3412" },
  { chave: "pressao",  nome: "Pressão",      unidade: "hPa", claro: "#ede9fe", escuro: "#5b21b6" },
  { chave: "umidade",  nome: "Umidade",      unidade: "%",   claro: "#ccfbf1", escuro: "#115e59" },
  { chave: "luz",      nome: "Luz",          unidade: "%",   claro: "#fef9c3", escuro: "#854d0e" },
];
const fmt = (v, c = 1) => (v == null || isNaN(v)) ? "—" : v.toLocaleString("pt-BR", { minimumFractionDigits: c, maximumFractionDigits: c });

// Dados do teste de 26/11 (copiados do LOG do cartão)
const LOG_TESTE = `# Balao meteorologico - reinicio 52
reinicio,tempo_s,temp_pt100_C,temp_bme_C,pressao_hPa,altitude_m,umidade_pct,luz_bruta,luz_pct,falha_pt100
52,5,-242.02,24.53,890.11,1079.7,55.8,154,0.9,0
52,10,-242.02,24.59,890.07,1080.1,55.2,167,1.0,0
# Balao meteorologico - reinicio 53
reinicio,tempo_s,temp_pt100_C,temp_bme_C,pressao_hPa,altitude_m,umidade_pct,luz_bruta,luz_pct,falha_pt100
53,5,-242.02,24.60,890.08,1080.0,54.5,157,1.0,0
53,10,-242.02,24.64,890.14,1079.4,54.1,166,1.0,0
53,15,-242.02,24.61,890.10,1079.8,53.5,156,1.0,0
53,20,-242.02,24.56,890.05,1080.2,53.3,144,0.9,0
53,25,-242.02,24.56,890.14,1079.4,53.4,158,1.0,0
53,30,-242.02,24.53,890.06,1080.1,53.4,167,1.0,0
53,35,-242.02,24.55,890.11,1079.7,53.5,162,1.0,0
53,40,-242.02,24.56,890.06,1080.1,54.1,144,0.9,0
53,45,-242.02,24.54,890.07,1080.1,54.3,163,1.0,0`;

// =====================================================================
//  LEITURA DOS ARQUIVOS (ignora lixo, comentários e cabeçalhos)
// =====================================================================
function lerTexto(texto) {
  const linhas = [];
  for (const bruta of texto.split(/\r?\n/)) {
    const l = bruta.trim();
    if (!l || l.startsWith("#") || l.startsWith("reinicio")) continue;
    const p = l.split(",");
    if (p.length !== COLUNAS.length) continue;
    const v = p.map(x => x === "" ? NaN : Number(x));
    if (v.some((x, i) => isNaN(x) && p[i] !== "")) continue;   // linha com lixo
    const o = {};
    COLUNAS.forEach((c, i) => o[c] = v[i]);
    linhas.push(o);
  }
  return linhas;
}

// Calcula o tempo de voo acumulado (o tempo_s zera quando a placa reinicia)
function preparar(linhas) {
  let deslocamento = 0, anterior = null;
  return linhas.map(d => {
    if (anterior && (d.reinicio !== anterior.reinicio || d.tempo_s < anterior.tempo_s)) {
      deslocamento = anterior.t + 5 - d.tempo_s;
    }
    const t = d.tempo_s + deslocamento;
    const ptOk = !isNaN(d.temp_pt100_C) && d.temp_pt100_C > -100 && d.temp_pt100_C < 100 && d.falha_pt100 === 0;
    const bmeOk = !isNaN(d.pressao_hPa) && d.pressao_hPa > 0;
    const r = { ...d, t, min: t / 60, ptOk, bmeOk, pt: ptOk ? d.temp_pt100_C : null };
    anterior = r;
    return r;
  });
}

// Voo simulado (só para demonstração)
function vooSimulado() {
  const linhas = [], h0 = 1100, topo = 28000;
  let h = h0, subindo = true, t = 0;
  const pressao = h => h < 11000 ? 1013.25 * Math.pow(1 - 2.25577e-5 * h, 5.25588) : 226.32 * Math.exp(-(h - 11000) / 6341.6);
  while (true) {
    t += 5;
    if (subindo) { h += 5 * 5 + (Math.random() - .5) * 4; if (h >= topo) subindo = false; }
    else { const vel = 8 + 25 * Math.max(0, (h - 5000) / topo); h -= vel * 5; if (h <= h0) break; }
    const tExt = h < 16500 ? 25 - 6.5 * (h - h0) / 1000 : -75.3 + (h - 16500) / 1000;
    const tInt = 25 - 28 * Math.min(1, h / 22000) + (Math.random() - .5) * .4;
    const um = Math.max(1, 62 - 55 * Math.min(1, h / 12000) + (Math.random() - .5) * 4);
    const luz = Math.min(100, (h < 3000 ? 55 : 88) + 10 * Math.sin(t / 37) + (Math.random() - .5) * 6);
    const p = pressao(h);
    linhas.push({ reinicio: 1, tempo_s: t, temp_pt100_C: +(tExt + (Math.random() - .5) * .6).toFixed(2),
      temp_bme_C: +tInt.toFixed(2), pressao_hPa: +p.toFixed(2),
      altitude_m: +(44330 * (1 - Math.pow(p / 1013.25, 0.1903))).toFixed(1),
      umidade_pct: +um.toFixed(1), luz_bruta: Math.round(Math.max(0, luz) * 163.83),
      luz_pct: +Math.max(0, luz).toFixed(1), falha_pt100: 0 });
  }
  return linhas;
}

// =====================================================================
//  DICA (tooltip)
// =====================================================================
const dica = document.getElementById("dica");
function mostrarDica(ev, html) {
  dica.innerHTML = html; dica.style.opacity = 1;
  const x = Math.min(ev.clientX + 14, window.innerWidth - dica.offsetWidth - 8);
  dica.style.left = x + "px"; dica.style.top = (ev.clientY + 14) + "px";
}
function esconderDica() { dica.style.opacity = 0; }

// =====================================================================
//  CARTÕES (KPIs) com situação, como num exame
// =====================================================================
function situacao(ok, alerta) { return ok ? ["Normal", "bg-green-100 text-green-800"] : alerta ? ["Atenção", "bg-amber-100 text-amber-800"] : ["Falha", "bg-red-100 text-red-800"]; }
function renderKPIs(D) {
  const pts = D.filter(d => d.ptOk), bme = D.filter(d => d.bmeOk);
  const durMin = D.length ? (D[D.length - 1].t - D[0].t) / 60 : 0;
  const luzMed = d3.mean(D, d => d.luz_pct);
  const cartoes = [
    { t: "Leituras", v: D.length.toLocaleString("pt-BR"), s: `${fmt(durMin, 1)} min de dados`, st: situacao(D.length > 0) },
    { t: "Altitude máxima", v: fmt(d3.max(bme, d => d.altitude_m), 0) + " m", s: "estimada pela pressão", st: situacao(bme.length > 0) },
    { t: "Temp. externa mínima", v: pts.length ? fmt(d3.min(pts, d => d.pt), 1) + " °C" : "inválida", s: "PT100", st: situacao(pts.length > D.length * .9, pts.length > 0) },
    { t: "Temp. interna média", v: fmt(d3.mean(bme, d => d.temp_bme_C), 1) + " °C", s: "BME280 (caixa)", st: situacao(bme.length > 0) },
    { t: "Pressão mínima", v: fmt(d3.min(bme, d => d.pressao_hPa), 1) + " hPa", s: "BME280", st: situacao(bme.length > 0) },
    { t: "Luz média", v: fmt(luzMed, 1) + " %", s: "LDR", st: situacao(luzMed >= 5, true) },
  ];
  document.getElementById("kpis").innerHTML = cartoes.map(c => `
    <div class="bg-white rounded-2xl shadow-sm border border-slate-200 p-4">
      <div class="flex items-start justify-between gap-2">
        <p class="text-xs font-medium text-slate-500">${c.t}</p>
        <span class="text-[10px] font-semibold px-2 py-0.5 rounded-full ${c.st[1]}">${c.st[0]}</span>
      </div>
      <p class="text-2xl font-bold mt-2 text-slate-900">${c.v}</p>
      <p class="text-xs text-slate-400 mt-1">${c.s}</p>
    </div>`).join("");
}

// =====================================================================
//  FUNÇÕES AUXILIARES DE GRÁFICO
// =====================================================================
function base(id, altura, m = { t: 10, r: 16, b: 34, l: 52 }) {
  const el = document.getElementById(id); el.innerHTML = "";
  const L = el.clientWidth || 600, A = altura;
  const svg = d3.select(el).append("svg").attr("viewBox", `0 0 ${L} ${A}`).attr("height", A);
  const g = svg.append("g").attr("transform", `translate(${m.l},${m.t})`);
  return { svg, g, w: L - m.l - m.r, h: A - m.t - m.b, L, A, m };
}
function semDados(id, msg = "Sem leituras válidas para este gráfico") {
  document.getElementById(id).innerHTML = `<div class="h-48 flex items-center justify-center text-sm text-slate-400 text-center px-4">${msg}</div>`;
}
function eixos(g, x, y, w, h, rotX = "Tempo (min)", rotY = "") {
  g.append("g").attr("class", "grade").call(d3.axisLeft(y).ticks(5).tickSize(-w).tickFormat(""));
  g.append("g").attr("class", "eixo").attr("transform", `translate(0,${h})`).call(d3.axisBottom(x).ticks(6));
  g.append("g").attr("class", "eixo").call(d3.axisLeft(y).ticks(5));
  g.append("text").attr("x", w).attr("y", h + 30).attr("text-anchor", "end").attr("class", "fill-slate-400 text-[11px]").text(rotX);
  if (rotY) g.append("text").attr("x", -40).attr("y", -2).attr("class", "fill-slate-400 text-[11px]").text(rotY);
}
// Linha vertical + dica ao passar o mouse (gráficos por tempo)
function interacao(c, D, x, linhasDica) {
  const guia = c.g.append("line").attr("y1", 0).attr("y2", c.h).attr("stroke", "#94a3b8").attr("stroke-dasharray", "3 3").style("opacity", 0);
  const bis = d3.bisector(d => d.min).center;
  c.g.append("rect").attr("width", c.w).attr("height", c.h).attr("fill", "transparent")
    .on("mousemove", ev => {
      const [mx] = d3.pointer(ev); const d = D[bis(D, x.invert(mx))]; if (!d) return;
      guia.attr("x1", x(d.min)).attr("x2", x(d.min)).style("opacity", 1);
      mostrarDica(ev, `<b>${fmt(d.min, 1)} min</b><br>` + linhasDica(d));
    })
    .on("mouseleave", () => { guia.style("opacity", 0); esconderDica(); });
}

// =====================================================================
//  1) ÁREA — altitude
// =====================================================================
function gAltitude(D) {
  const V = D.filter(d => d.bmeOk); if (!V.length) return semDados("gAltitude");
  const c = base("gAltitude", 280);
  const x = d3.scaleLinear().domain(d3.extent(V, d => d.min)).range([0, c.w]);
  const ext = d3.extent(V, d => d.altitude_m), folga = Math.max(20, (ext[1] - ext[0]) * .1);
  const y = d3.scaleLinear().domain([ext[0] - folga, ext[1] + folga]).nice().range([c.h, 0]);
  eixos(c.g, x, y, c.w, c.h, "Tempo (min)", "m");
  const grad = c.svg.append("defs").append("linearGradient").attr("id", "gradAlt").attr("x1", 0).attr("x2", 0).attr("y1", 0).attr("y2", 1);
  grad.append("stop").attr("offset", "0%").attr("stop-color", COR.altitude).attr("stop-opacity", .35);
  grad.append("stop").attr("offset", "100%").attr("stop-color", COR.altitude).attr("stop-opacity", .02);
  c.g.append("path").datum(V).attr("fill", "url(#gradAlt)")
    .attr("d", d3.area().x(d => x(d.min)).y0(c.h).y1(d => y(d.altitude_m)).curve(d3.curveMonotoneX));
  c.g.append("path").datum(V).attr("fill", "none").attr("stroke", COR.altitude).attr("stroke-width", 2)
    .attr("d", d3.line().x(d => x(d.min)).y(d => y(d.altitude_m)).curve(d3.curveMonotoneX));
  const topo = V.reduce((a, b) => b.altitude_m > a.altitude_m ? b : a);
  c.g.append("circle").attr("cx", x(topo.min)).attr("cy", y(topo.altitude_m)).attr("r", 4.5).attr("fill", COR.altitude).attr("stroke", "white").attr("stroke-width", 2);
  c.g.append("text").attr("x", Math.min(x(topo.min) + 8, c.w - 4)).attr("y", y(topo.altitude_m) - 8)
    .attr("text-anchor", x(topo.min) > c.w - 120 ? "end" : "start").attr("class", "fill-blue-700 text-xs font-semibold")
    .text(`Máx: ${fmt(topo.altitude_m, 0)} m`);
  interacao(c, V, x, d => `Altitude: <b>${fmt(d.altitude_m, 0)} m</b>`);
}

// =====================================================================
//  2) ROSCA — qualidade das leituras
// =====================================================================
function gQualidade(D) {
  if (!D.length) return semDados("gQualidade");
  const partes = [
    { nome: "Todas válidas", v: D.filter(d => d.ptOk && d.bmeOk).length, cor: COR.ok },
    { nome: "PT100 inválido", v: D.filter(d => !d.ptOk && d.bmeOk).length, cor: COR.erro },
    { nome: "BME280 sem leitura", v: D.filter(d => !d.bmeOk).length, cor: COR.alerta },
  ].filter(p => p.v > 0);
  const c = base("gQualidade", 280, { t: 0, r: 0, b: 0, l: 0 });
  const raio = Math.min(c.w, 190) / 2;
  const g = c.g.append("g").attr("transform", `translate(${c.w / 2},${raio + 6})`);
  const arco = d3.arc().innerRadius(raio * .62).outerRadius(raio).cornerRadius(4).padAngle(.02);
  g.selectAll("path").data(d3.pie().value(d => d.v).sort(null)(partes)).join("path")
    .attr("d", arco).attr("fill", d => d.data.cor)
    .on("mousemove", (ev, d) => mostrarDica(ev, `${d.data.nome}: <b>${d.data.v}</b> (${fmt(100 * d.data.v / D.length, 1)}%)`))
    .on("mouseleave", esconderDica);
  const valida = D.filter(d => d.ptOk && d.bmeOk).length;
  g.append("text").attr("text-anchor", "middle").attr("y", -2).attr("class", "fill-slate-900 text-2xl font-bold").text(fmt(100 * valida / D.length, 0) + "%");
  g.append("text").attr("text-anchor", "middle").attr("y", 18).attr("class", "fill-slate-500 text-xs").text("totalmente válidas");
  const leg = c.g.append("g").attr("transform", `translate(${c.w / 2 - 70},${2 * raio + 24})`);
  partes.forEach((p, i) => {
    const l = leg.append("g").attr("transform", `translate(0,${i * 18})`);
    l.append("rect").attr("width", 10).attr("height", 10).attr("rx", 2).attr("fill", p.cor);
    l.append("text").attr("x", 16).attr("y", 9).attr("class", "fill-slate-600 text-xs").text(`${p.nome} (${p.v})`);
  });
  c.svg.attr("height", 2 * raio + 30 + partes.length * 18).attr("viewBox", `0 0 ${c.L} ${2 * raio + 30 + partes.length * 18}`);
}

// =====================================================================
//  3) LINHAS — temperaturas
// =====================================================================
function gTemperatura(D) {
  const V = D.filter(d => d.bmeOk || d.ptOk); if (!V.length) return semDados("gTemperatura");
  const c = base("gTemperatura", 260);
  const x = d3.scaleLinear().domain(d3.extent(V, d => d.min)).range([0, c.w]);
  const vals = V.flatMap(d => [d.bmeOk ? d.temp_bme_C : null, d.pt]).filter(v => v != null);
  const ext = d3.extent(vals), folga = Math.max(1, (ext[1] - ext[0]) * .1);
  const y = d3.scaleLinear().domain([ext[0] - folga, ext[1] + folga]).nice().range([c.h, 0]);
  eixos(c.g, x, y, c.w, c.h, "Tempo (min)", "°C");
  if (y.domain()[0] < 0 && y.domain()[1] > 0)
    c.g.append("line").attr("x1", 0).attr("x2", c.w).attr("y1", y(0)).attr("y2", y(0)).attr("stroke", "#94a3b8");
  const serie = (acesso, cor) => c.g.append("path").datum(V).attr("fill", "none").attr("stroke", cor).attr("stroke-width", 2)
    .attr("d", d3.line().defined(d => acesso(d) != null).x(d => x(d.min)).y(d => y(acesso(d))).curve(d3.curveMonotoneX));
  serie(d => d.bmeOk ? d.temp_bme_C : null, COR.bme);
  serie(d => d.pt, COR.pt100);
  const leg = c.g.append("g").attr("transform", `translate(${c.w - 230},4)`);
  [["PT100 (fora)", COR.pt100], ["BME280 (caixa)", COR.bme]].forEach(([n, cor], i) => {
    leg.append("line").attr("x1", i * 115).attr("x2", i * 115 + 16).attr("y1", 6).attr("y2", 6).attr("stroke", cor).attr("stroke-width", 3);
    leg.append("text").attr("x", i * 115 + 22).attr("y", 10).attr("class", "fill-slate-600 text-xs").text(n);
  });
  if (!D.some(d => d.ptOk))
    c.g.append("text").attr("x", c.w / 2).attr("y", c.h - 10).attr("text-anchor", "middle").attr("class", "fill-red-600 text-xs font-medium")
      .text("PT100 sem leituras válidas — confira a ligação do MAX31865");
  interacao(c, V, x, d => `PT100: <b>${d.ptOk ? fmt(d.pt, 2) + " °C" : "inválido"}</b><br>BME280: <b>${fmt(d.temp_bme_C, 2)} °C</b>`);
}

// =====================================================================
//  4) MEDIDOR — umidade
// =====================================================================
function gUmidade(D) {
  const V = D.filter(d => d.bmeOk && !isNaN(d.umidade_pct)); if (!V.length) return semDados("gUmidade");
  const atual = V[V.length - 1].umidade_pct, mn = d3.min(V, d => d.umidade_pct), mx = d3.max(V, d => d.umidade_pct);
  const c = base("gUmidade", 230, { t: 0, r: 0, b: 0, l: 0 });
  const r = Math.min(c.w / 2 - 10, 120), cx = c.w / 2, cy = r + 20;
  const ang = d3.scaleLinear().domain([0, 100]).range([-Math.PI / 2, Math.PI / 2]);
  const g = c.g.append("g").attr("transform", `translate(${cx},${cy})`);
  const arco = d3.arc().innerRadius(r * .72).outerRadius(r).cornerRadius(6);
  g.append("path").attr("d", arco({ startAngle: ang(0), endAngle: ang(100) })).attr("fill", "#e2e8f0");
  g.append("path").attr("d", arco({ startAngle: ang(mn), endAngle: ang(mx) })).attr("fill", COR.umidade).attr("opacity", .25);
  g.append("path").attr("d", arco({ startAngle: ang(0), endAngle: ang(atual) })).attr("fill", COR.umidade);
  g.append("text").attr("text-anchor", "middle").attr("y", -8).attr("class", "fill-slate-900 text-3xl font-bold").text(fmt(atual, 0) + "%");
  g.append("text").attr("text-anchor", "middle").attr("y", 12).attr("class", "fill-slate-500 text-xs").text("última leitura");
  [0, 50, 100].forEach(v => {
    const a = ang(v) - Math.PI / 2;
    g.append("text").attr("x", Math.cos(a) * (r + 12)).attr("y", Math.sin(a) * (r + 12) + 4)
      .attr("text-anchor", v === 0 ? "end" : v === 100 ? "start" : "middle").attr("class", "fill-slate-400 text-[10px]").text(v);
  });
  c.g.append("text").attr("x", cx).attr("y", cy + 34).attr("text-anchor", "middle").attr("class", "fill-slate-500 text-xs")
    .text(`mín ${fmt(mn, 0)}%  ·  máx ${fmt(mx, 0)}%`);
}

// =====================================================================
//  5) DISPERSÃO — perfil vertical (temperatura × altitude)
// =====================================================================
function gPerfil(D) {
  const V = D.filter(d => d.ptOk && d.bmeOk);
  if (!V.length) return semDados("gPerfil", "Precisa de leituras válidas do PT100 e do BME280");
  const c = base("gPerfil", 260);
  const ex = d3.extent(V, d => d.pt), ey = d3.extent(V, d => d.altitude_m);
  const x = d3.scaleLinear().domain([ex[0] - 2, ex[1] + 2]).nice().range([0, c.w]);
  const y = d3.scaleLinear().domain([ey[0] - 50, ey[1] + 50]).nice().range([c.h, 0]);
  eixos(c.g, x, y, c.w, c.h, "Temperatura externa (°C)", "m");
  const iTopo = d3.maxIndex(V, d => d.altitude_m);
  const amostra = V.length > 800 ? V.filter((_, i) => i % Math.ceil(V.length / 800) === 0) : V;
  c.g.selectAll("circle").data(amostra).join("circle")
    .attr("cx", d => x(d.pt)).attr("cy", d => y(d.altitude_m)).attr("r", 3)
    .attr("fill", d => V.indexOf(d) <= iTopo ? COR.pt100 : COR.altitude).attr("opacity", .55)
    .on("mousemove", (ev, d) => mostrarDica(ev, `${fmt(d.altitude_m, 0)} m<br><b>${fmt(d.pt, 1)} °C</b>`))
    .on("mouseleave", esconderDica);
  const leg = c.g.append("g").attr("transform", `translate(${c.w - 140},4)`);
  [["Subida", COR.pt100], ["Descida", COR.altitude]].forEach(([n, cor], i) => {
    leg.append("circle").attr("cx", i * 70 + 5).attr("cy", 6).attr("r", 4).attr("fill", cor);
    leg.append("text").attr("x", i * 70 + 13).attr("y", 10).attr("class", "fill-slate-600 text-xs").text(n);
  });
}

// =====================================================================
//  6) LINHA LOG — pressão
// =====================================================================
function gPressao(D) {
  const V = D.filter(d => d.bmeOk); if (!V.length) return semDados("gPressao");
  const c = base("gPressao", 260);
  const x = d3.scaleLinear().domain(d3.extent(V, d => d.min)).range([0, c.w]);
  const ext = d3.extent(V, d => d.pressao_hPa);
  const usaLog = ext[1] / ext[0] > 3;
  const y = usaLog ? d3.scaleLog().domain([ext[0] * .9, ext[1] * 1.05]).range([c.h, 0])
                   : d3.scaleLinear().domain([ext[0] - Math.max(1, (ext[1] - ext[0]) * .2), ext[1] + Math.max(1, (ext[1] - ext[0]) * .2)]).nice().range([c.h, 0]);
  document.getElementById("subPressao").textContent = usaLog ? "Linha em escala logarítmica (a pressão cai muito com a altitude)" : "Linha · escala normal (pouca variação de pressão)";
  c.g.append("g").attr("class", "grade").call(d3.axisLeft(y).ticks(4).tickSize(-c.w).tickFormat(""));
  c.g.append("g").attr("class", "eixo").attr("transform", `translate(0,${c.h})`).call(d3.axisBottom(x).ticks(5));
  c.g.append("g").attr("class", "eixo").call(usaLog ? d3.axisLeft(y).tickValues([1, 2, 5, 10, 20, 50, 100, 200, 500, 1000].filter(v => v >= y.domain()[0] && v <= y.domain()[1])).tickFormat(d3.format("~d")) : d3.axisLeft(y).ticks(5));
  c.g.append("text").attr("x", c.w).attr("y", c.h + 30).attr("text-anchor", "end").attr("class", "fill-slate-400 text-[11px]").text("Tempo (min)");
  c.g.append("text").attr("x", -40).attr("y", -2).attr("class", "fill-slate-400 text-[11px]").text("hPa");
  if (ext[0] < 300 && ext[1] > 300) {
    c.g.append("line").attr("x1", 0).attr("x2", c.w).attr("y1", y(300)).attr("y2", y(300)).attr("stroke", COR.alerta).attr("stroke-dasharray", "4 3");
    c.g.append("text").attr("x", 4).attr("y", y(300) - 4).attr("class", "fill-amber-600 text-[10px]").text("300 hPa: limite de precisão do BME280");
  }
  c.g.append("path").datum(V).attr("fill", "none").attr("stroke", COR.pressao).attr("stroke-width", 2)
    .attr("d", d3.line().x(d => x(d.min)).y(d => y(d.pressao_hPa)).curve(d3.curveMonotoneX));
  interacao(c, V, x, d => `Pressão: <b>${fmt(d.pressao_hPa, 1)} hPa</b>`);
}

// =====================================================================
//  7) BARRAS — luminosidade (média por intervalo)
// =====================================================================
function gLuz(D) {
  if (!D.length) return semDados("gLuz");
  const nBarras = Math.min(30, D.length);
  const [t0, t1] = d3.extent(D, d => d.min), passo = (t1 - t0) / nBarras || 1;
  const grupos = d3.range(nBarras).map(i => {
    const a = t0 + i * passo, b = a + passo;
    const sel = D.filter(d => d.min >= a && (i === nBarras - 1 ? d.min <= b : d.min < b));
    return { a, b, v: sel.length ? d3.mean(sel, d => d.luz_pct) : null };
  }).filter(g => g.v != null);
  const c = base("gLuz", 260);
  const x = d3.scaleBand().domain(grupos.map((_, i) => i)).range([0, c.w]).padding(.2);
  const y = d3.scaleLinear().domain([0, 100]).range([c.h, 0]);
  const cor = d3.scaleSequential(d3.interpolateYlOrBr).domain([-20, 110]);
  c.g.append("g").attr("class", "grade").call(d3.axisLeft(y).ticks(5).tickSize(-c.w).tickFormat(""));
  c.g.append("g").attr("class", "eixo").call(d3.axisLeft(y).ticks(5).tickFormat(d => d + "%"));
  c.g.append("g").attr("class", "eixo").attr("transform", `translate(0,${c.h})`)
    .call(d3.axisBottom(x).tickValues(x.domain().filter((_, i) => i % Math.ceil(grupos.length / 5) === 0)).tickFormat(i => fmt(grupos[i].a, (t1 - t0) < 5 ? 1 : 0)));
  c.g.append("text").attr("x", c.w).attr("y", c.h + 30).attr("text-anchor", "end").attr("class", "fill-slate-400 text-[11px]").text("Início do intervalo (min)");
  c.g.selectAll(".barra").data(grupos).join("rect").attr("class", "barra")
    .attr("x", (_, i) => x(i)).attr("width", x.bandwidth())
    .attr("y", d => y(Math.max(d.v, .8))).attr("height", d => c.h - y(Math.max(d.v, .8))).attr("rx", 3)
    .attr("fill", d => cor(d.v))
    .on("mousemove", (ev, d) => mostrarDica(ev, `${fmt(d.a, 1)}–${fmt(d.b, 1)} min<br>Luz média: <b>${fmt(d.v, 1)}%</b>`))
    .on("mouseleave", esconderDica);
}

// =====================================================================
//  8) MAPA DE CALOR — todos os indicadores ao longo do tempo
// =====================================================================
function gCalor(D) {
  if (!D.length) return semDados("gCalor");
  const acesso = {
    altitude: d => d.bmeOk ? d.altitude_m : null,
    pt100:    d => d.pt,
    bme:      d => d.bmeOk ? d.temp_bme_C : null,
    pressao:  d => d.bmeOk ? d.pressao_hPa : null,
    umidade:  d => d.bmeOk ? d.umidade_pct : null,
    luz:      d => d.luz_pct,
  };
  // Divide o tempo em N intervalos iguais e tira a média de cada um
  const nCol = Math.min(N_INTERVALOS_CALOR, D.length);
  const [t0, t1] = d3.extent(D, d => d.min), passo = (t1 - t0) / nCol || 1;
  const cols = d3.range(nCol).map(i => D.filter(d => d.min >= t0 + i * passo && (i === nCol - 1 || d.min < t0 + (i + 1) * passo)));
  const casasT = (t1 - t0) < 5 ? 1 : 0;
  const c = base("gCalor", 56 + ESCALAS_CALOR.length * 42, { t: 22, r: 220, b: 34, l: 100 });
  const x = d3.scaleBand().domain(d3.range(nCol)).range([0, c.w]).padding(.05);
  const y = d3.scaleBand().domain(ESCALAS_CALOR.map(e => e.nome)).range([0, c.h]).padding(.12);
  c.g.append("g").attr("class", "eixo").call(d3.axisLeft(y).tickSize(0)).select(".domain").remove();
  c.g.append("g").attr("class", "eixo").attr("transform", `translate(0,${c.h})`)
    .call(d3.axisBottom(x).tickSize(0).tickPadding(8)
      .tickFormat(i => `${fmt(t0 + i * passo, casasT)} a ${fmt(t0 + (i + 1) * passo, casasT)} min`))
    .select(".domain").remove();
  const defs = c.svg.append("defs");
  const lx = c.w + 18;
  c.g.append("text").attr("x", lx + 100).attr("y", -8).attr("text-anchor", "middle")
    .attr("class", "fill-slate-400 text-[10px]").text("menor valor → maior valor medido");

  ESCALAS_CALOR.forEach((e, k) => {
    const medias = cols.map(sel => {
      const v = sel.map(acesso[e.chave]).filter(v => v != null && !isNaN(v));
      return v.length ? d3.mean(v) : null;
    });
    const validos = medias.filter(v => v != null);
    const [mn, mx] = validos.length ? d3.extent(validos) : [0, 0];
    // casas decimais conforme o tamanho da variação (para mostrar diferenças pequenas)
    const amp = mx - mn;
    const casas = amp === 0 ? 1 : amp < 0.5 ? 2 : amp < 10 ? 1 : 0;
    // Escala RELATIVA: menor média = cor clara, maior média = cor escura
    const t = v => amp === 0 ? 0.5 : (v - mn) / amp;
    const cor = v => d3.interpolateRgb(e.claro, e.escuro)(t(v));

    const cel = c.g.selectAll(null).data(medias.map((v, i) => ({ v, i }))).join("g");
    cel.append("rect")
      .attr("x", d => x(d.i)).attr("y", y(e.nome)).attr("width", x.bandwidth()).attr("height", y.bandwidth()).attr("rx", 4)
      .attr("fill", d => d.v == null ? "#f8fafc" : cor(d.v))
      .attr("stroke", d => d.v == null ? "#e2e8f0" : "none");
    cel.append("text")
      .attr("x", d => x(d.i) + x.bandwidth() / 2).attr("y", y(e.nome) + y.bandwidth() / 2 + 4)
      .attr("text-anchor", "middle").attr("class", "text-[11px] font-semibold")
      .attr("fill", d => d.v == null ? "#94a3b8" : t(d.v) > .55 ? "#ffffff" : "#1e293b")
      .text(d => d.v == null ? "sem leitura" : `${fmt(d.v, casas)} ${e.unidade}`);
    cel.on("mousemove", (ev, d) => mostrarDica(ev,
        `${e.nome}<br>${fmt(t0 + d.i * passo, casasT)} a ${fmt(t0 + (d.i + 1) * passo, casasT)} min<br><b>${d.v == null ? "sem leitura" : fmt(d.v, casas + 1) + " " + e.unidade}</b>`))
      .on("mouseleave", esconderDica);

    // Legenda da linha: barra do claro ao escuro com o menor e o maior valor medido
    const gid = "gradCalor" + k, ly = y(e.nome) + y.bandwidth() / 2;
    const grad = defs.append("linearGradient").attr("id", gid);
    grad.append("stop").attr("offset", "0%").attr("stop-color", e.claro);
    grad.append("stop").attr("offset", "100%").attr("stop-color", e.escuro);
    if (!validos.length) {
      c.g.append("text").attr("x", lx).attr("y", ly + 4).attr("class", "fill-slate-400 text-[10px]").text("sem leituras válidas");
      return;
    }
    c.g.append("text").attr("x", lx + 52).attr("y", ly + 4).attr("text-anchor", "end").attr("class", "fill-slate-500 text-[10px]").text(fmt(mn, casas));
    c.g.append("rect").attr("x", lx + 58).attr("y", ly - 5).attr("width", 80).attr("height", 10).attr("rx", 3)
      .attr("fill", `url(#${gid})`).attr("stroke", "#cbd5e1").attr("stroke-width", .5);
    c.g.append("text").attr("x", lx + 144).attr("y", ly + 4).attr("class", "fill-slate-500 text-[10px]").text(`${fmt(mx, casas)} ${e.unidade}`);
  });
}

// =====================================================================
//  TABELA
// =====================================================================
function renderTabela(D) {
  document.getElementById("tabCab").innerHTML = "<tr>" + COLUNAS.map(c => `<th class="py-2 pr-4 font-medium">${c}</th>`).join("") + "</tr>";
  const ult = D.slice(-12).reverse();
  document.getElementById("tabCorpo").innerHTML = ult.map(d => "<tr>" + COLUNAS.map(c => {
    const ruim = (c === "temp_pt100_C" && !d.ptOk) || (c === "falha_pt100" && d.falha_pt100 !== 0);
    return `<td class="py-1.5 pr-4 ${ruim ? "text-red-600 font-semibold" : ""}">${isNaN(d[c]) ? "" : d[c]}</td>`;
  }).join("") + "</tr>").join("");
  document.getElementById("totalLinhas").textContent = `mostrando ${ult.length} de ${D.length} leituras (mais recentes primeiro)`;
}

// =====================================================================
//  DESENHAR TUDO
// =====================================================================
let DADOS = [];
function desenhar() {
  renderKPIs(DADOS); gAltitude(DADOS); gQualidade(DADOS); gTemperatura(DADOS); gUmidade(DADOS);
  gPerfil(DADOS); gPressao(DADOS); gLuz(DADOS); gCalor(DADOS); renderTabela(DADOS);
}
function carregar(linhas, fonte, simulado = false) {
  DADOS = preparar(linhas);
  document.getElementById("fonte").textContent = fonte + ` (${DADOS.length} leituras)`;
  document.getElementById("avisoSimulado").classList.toggle("hidden", !simulado);
  desenhar();
}

document.getElementById("btnTeste").onclick = () => carregar(lerTexto(LOG_TESTE), "Dados do teste de 26/11");
document.getElementById("btnSimulado").onclick = () => carregar(vooSimulado(), "Voo simulado", true);
document.getElementById("arquivo").onchange = async ev => {
  const arquivos = [...ev.target.files].sort((a, b) => a.name.localeCompare(b.name));
  if (!arquivos.length) return;
  let linhas = [];
  for (const f of arquivos) {
    const texto = await new Promise(res => { const r = new FileReader(); r.onload = () => res(r.result); r.readAsText(f, "ISO-8859-1"); });
    linhas = linhas.concat(lerTexto(texto));
  }
  if (!linhas.length) { alert("Nenhuma leitura válida nesses arquivos. Confira se são os LOGs certos."); return; }
  carregar(linhas, arquivos.map(f => f.name).join(", "));
};
let espera;
window.addEventListener("resize", () => { clearTimeout(espera); espera = setTimeout(desenhar, 150); });

carregar(lerTexto(LOG_TESTE), "Dados do teste de 26/11");
