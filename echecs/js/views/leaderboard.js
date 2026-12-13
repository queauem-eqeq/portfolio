import { configured, sb, session } from "../supa.js";
import { avatar, esc } from "../ui.js";

export async function render(root) {
  root.innerHTML = `<div class="page">
    <div class="page-head"><p class="label">Elo · parties classées</p><h1 class="display">Classement</h1></div>
    <div id="lb" class="table-wrap"><div class="loading"><span class="spinner"></span></div></div></div>`;
  const box = root.querySelector("#lb");
  if (!configured) { box.innerHTML = `<p class="muted">Le classement sera disponible une fois le mode en ligne configuré.</p>`; return; }
  const { data, error } = await sb.from("profiles").select("id,username,avatar_url,rating,games,wins,draws,losses")
    .gt("games", 0).order("rating", { ascending: false }).limit(100);
  if (error) { box.innerHTML = `<p class="muted">${esc(error.message)}</p>`; return; }
  if (!data.length) { box.innerHTML = `<p class="muted">Personne n'a encore joué de partie classée. Soyez le premier !</p>`; return; }
  box.innerHTML = `<table class="table lb">
    <thead><tr><th>#</th><th>Joueur</th><th class="r">Elo</th><th class="r hide-sm">Parties</th><th class="r hide-sm">V / N / D</th><th class="r">Victoires</th></tr></thead>
    <tbody>${data.map((p, i) => `
      <tr class="${p.id === session.user?.id ? "me" : ""}">
        <td class="rank ${i < 3 ? "podium" : ""}">${String(i + 1).padStart(2, "0")}</td>
        <td><a class="player-cell" href="#/@/${esc(p.username)}">${avatar(p, 30)}<span>${esc(p.username)}</span></a></td>
        <td class="r mono big">${p.rating}</td>
        <td class="r mono hide-sm">${p.games}</td>
        <td class="r mono hide-sm">${p.wins} / ${p.draws} / ${p.losses}</td>
        <td class="r mono">${Math.round((100 * p.wins) / p.games)} %</td>
      </tr>`).join("")}</tbody></table>`;
}
