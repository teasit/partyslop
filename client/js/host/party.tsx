import type { HostApi } from '../common/api.js';
import { t } from '../common/i18n.js';
import { Standings, TeamsBar } from '../ui/components.js';
import { draw, gameSettings } from '../ui/lobby.js';
import { gamePicker } from './lobby.js';
import { PartyRound } from '../ui/party.js';
import type { HostScreen } from './main.js';
import type { HostRoomMsg, HostToServer } from '/shared/protocol.js';

/** Between the games of a Slop-Party: its table, and the drawn game with the host's buttons. */
export function mountParty(el: HTMLElement, api: HostApi): HostScreen {
  const { audio } = api;
  el.classList.add('party-screen');
  let room: HostRoomMsg | null = null;
  let settingsNo = 0;
  const picker = gamePicker(api);
  const settings = gameSettings((m) => api.send(m), { click: () => audio.click() });
  const send = (cmd: HostToServer) => {
    audio.click();
    api.send(cmd);
  };

  function render() {
    if (!room?.party) return;
    const { party } = room;
    picker.update(room);
    draw(
      el,
      <PartyRound
        party={party}
        pool={room.partySetup}
        games={room.games}
        cards={picker.el}
        sortBar={picker.bar}
        settings={settings}
        settingsNo={settingsNo}
        send={send}
      >
        <div class="party-table" key={`table ${party.round} ${party.over}`}>
          {party.teams && <Teams room={room} api={api} />}
          <Standings
            api={api}
            title={t(party.over ? 'party.final' : 'party.standings')}
            standings={party.players.map((s) => ({
              pid: s.id,
              rank: s.rank,
              score: s.points,
              delta: s.last,
            }))}
            label={api.fmt}
          />
        </div>
      </PartyRound>,
    );
  }

  return {
    update(r: HostRoomMsg) {
      room = r;
      render();
    },
    onSettings(m) {
      settings.onSettings(m);
      settingsNo++;
      render();
    },
    onSettingsChanged(gameId) {
      settings.changed(gameId, room?.party?.next?.gameId === gameId && !!settings.values(gameId));
    },
    destroy() {
      picker.destroy();
      draw(el, null);
    },
  };
}

/** The party's teams, best first. */
function Teams({ room, api }: { room: HostRoomMsg; api: HostApi }) {
  const here = room.players.filter((p) => !p.bot);
  return (
    <TeamsBar
      api={api}
      teams={(room.party?.teams ?? []).map((s) => {
        const { name = '', color = '' } = room.teams.list[s.id] ?? {};
        const members = here.filter((p) => p.team === s.id).map((p) => p.id);
        return { id: s.id, name, color, members, score: s.points };
      })}
    />
  );
}
