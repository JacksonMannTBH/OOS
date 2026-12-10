"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { usesAppleBackend } from "@/lib/apple-backend";
import { getDevicePreference, RIDER_MAP_SETUP_KEY, updateDevicePreferences } from "@/lib/device-preferences";
import { NEW_RIDER_ICON_IDS } from "@/lib/elite-rider-icons";
import { hasNativeRiderSharing, loadRiderProfile, updateRiderProfile } from "@/lib/rider-profile-client";
import type { RiderProfile } from "@/lib/rider-sharing";
import { SettingsCard } from "./SettingsCard";
import { RideDialog } from "./RideDialog";
import { PIXEL_RIDER_ICONS, PixelRiderIcon, type PixelRiderIconId } from "./PixelRiderIcon";

type Preferences = { visible: boolean; shareSpeed: boolean; username: string; icon: PixelRiderIconId };
const DEFAULTS: Preferences = { visible: false, shareSpeed: false, username: "", icon: "eye" };
const MAP_SETUP_DEFAULTS = { visible: true, shareSpeed: true };
const ICON_REPLACEMENTS: Record<string, PixelRiderIconId> = {
  biohazard: "radioactive",
  "clapping-hands-sign": "skull",
  "bird-filled": "middle-finger",
  "slightly-smiling-face-small": "middle-finger",
  "black-sun-with-rays-filled": "strawberry",
  "bomb-filled": "pistol-filled",
  "bow-and-arrow": "dagger-knife-small",
  buddy: "face-with-no-good-gesture",
  bug: "game-die",
  "bye-face": "ghost",
  camera: "gem-stone",
  "clapper-board": "slightly-smiling-face",
};

function mapSetup(profileId: string): Pick<Preferences, "visible" | "shareSpeed"> {
  try {
    const draft = JSON.parse(getDevicePreference(RIDER_MAP_SETUP_KEY) ?? "null");
    if (draft?.profileId === profileId && typeof draft.visible === "boolean" && typeof draft.shareSpeed === "boolean") {
      return { visible: draft.visible, shareSpeed: draft.shareSpeed };
    }
  } catch { /* Use the initial choices if the local draft cannot be read. */ }
  return MAP_SETUP_DEFAULTS;
}

function normalizePreferences(saved: RiderProfile): Preferences {
  try {
    const savedIcon = typeof saved?.icon === "string" && Object.hasOwn(ICON_REPLACEMENTS, saved.icon)
      ? ICON_REPLACEMENTS[saved.icon] : saved?.icon;
    const username = typeof saved?.username === "string" ? saved.username.slice(0, 20) : "";
    const sharing = saved.elite && !username ? mapSetup(saved.id) : {
      visible: typeof saved?.visible === "boolean" ? saved.visible : DEFAULTS.visible,
      shareSpeed: typeof saved?.shareSpeed === "boolean" ? saved.shareSpeed : DEFAULTS.shareSpeed,
    };
    return { ...sharing, username, icon: PIXEL_RIDER_ICONS.find(item => item.id === savedIcon)?.id ?? DEFAULTS.icon };
  } catch { return DEFAULTS; }
}

export function EliteSettings() {
  const availableIcons = usesAppleBackend() ? PIXEL_RIDER_ICONS : PIXEL_RIDER_ICONS.filter(item =>
    !NEW_RIDER_ICON_IDS.some(id => id === item.id));
  const [preferences, setPreferences] = useState<Preferences>(DEFAULTS);
  const current = useRef(DEFAULTS);
  const profileId = useRef<string | null>(null);
  const revision = useRef(0);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState("");
  const [usernameDraft, setUsernameDraft] = useState("");
  const [savingUsername, setSavingUsername] = useState(false);
  const [usernameSaved, setUsernameSaved] = useState(false);
  const usernameInput = useRef<HTMLInputElement>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [elite, setElite] = useState(false);
  const [confirmSharing, setConfirmSharing] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const pickerButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    let cancelled=false;
    setError("");
    void loadRiderProfile().then(profile=>{
      if(cancelled)return;
      profileId.current = profile.id;
      current.current=normalizePreferences(profile); setPreferences(current.current);
      setUsernameDraft(current.current.username); setElite(profile.elite); setReady(true);
    }).catch(error=>{ if(!cancelled)setError(error instanceof Error ? error.message : "Your profile could not be loaded."); });
    return ()=>{cancelled=true;};
  }, [attempt]);

  async function update(changes: Partial<Preferences>): Promise<boolean> {
    if(busy)return false;
    setBusy(true);
    const previous = current.current;
    const next = { ...current.current, ...changes };
    const draftUpdate = elite && !previous.username && !changes.username &&
      (changes.visible !== undefined || changes.shareSpeed !== undefined);
    const change = ++revision.current;
    current.current = next;
    setPreferences(next);
    setError("");
    try {
      // The switches begin on in setup. Publish the chosen values with the first
      // username after the rider has seen what Save and share does.
      if (draftUpdate) {
        await updateDevicePreferences({
          [RIDER_MAP_SETUP_KEY]: JSON.stringify({ profileId: profileId.current, visible: next.visible, shareSpeed: next.shareSpeed }),
        });
        return true;
      }
      const profile=await updateRiderProfile(changes);
      current.current=normalizePreferences(profile);setPreferences(current.current);setElite(profile.elite);
      if (!previous.username && current.current.username) void updateDevicePreferences({ [RIDER_MAP_SETUP_KEY]: null }).catch(() => {});
      return true;
    } catch (error) {
      if (revision.current === change) {
        // The iPhone stops sending speed before saving the server preference.
        const stoppedOnPhone = !draftUpdate && changes.shareSpeed === false && hasNativeRiderSharing();
        const effective = stoppedOnPhone ? { ...previous, shareSpeed: false } : previous;
        current.current = effective;
        setPreferences(effective);
        setError(stoppedOnPhone
          ? "Speed sharing is off on this iPhone. The server setting couldn’t be saved."
          : error instanceof Error ? error.message : "Your changes could not be saved. Please try again.");
      }
      return false;
    } finally {setBusy(false);}
  }

  async function saveUsername(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const { username, visible, shareSpeed } = current.current;
    if (!ready || savingUsername || !usernameDraft || usernameDraft === username) return;
    setSavingUsername(true);
    const saved = await update(username ? { username: usernameDraft } : { username: usernameDraft, visible, shareSpeed });
    setSavingUsername(false);
    if (saved) {
      setUsernameSaved(true);
      usernameInput.current?.blur();
    }
  }

  function closePicker() {
    setPickerOpen(false);
    requestAnimationFrame(() => pickerButton.current?.focus({ preventScroll: true }));
  }

  const firstSharingSave = !preferences.username && preferences.visible;
  return <>
    <section className="ss-settings-card">
      <div className="ss-settings-card__header ss-elite-map-icon-row">
        <h2>Your map icon</h2>
        <button ref={pickerButton} type="button" className="ss-elite-selected-icon" aria-label="Change map icon" aria-haspopup="dialog" aria-expanded={pickerOpen} disabled={!ready || busy || !elite} onClick={() => setPickerOpen(true)}>
          <PixelRiderIcon icon={preferences.icon} />
        </button>
      </div>
    </section>
    <SettingsCard title="Username">
      <form className="ss-elite-username" onSubmit={event => void saveUsername(event)}>
        <input ref={usernameInput} aria-label="Username" type="text" value={usernameDraft} disabled={!ready || busy || !elite} maxLength={20} placeholder="Choose your username" autoCapitalize="none" autoCorrect="off" spellCheck={false} onChange={event => { setUsernameDraft(event.target.value.replace(/[^a-zA-Z0-9_]/g, "")); setUsernameSaved(false); }} aria-describedby={firstSharingSave ? "elite-username-help elite-sharing-setup" : "elite-username-help"} />
        <p id="elite-username-help" className="ss-elite-caption">Up to 20 letters, numbers or underscores.</p>
        {firstSharingSave && <p id="elite-sharing-setup" className="ss-elite-caption">Save and share lets everyone using OOS see your precise location, username, icon, ride distance, and riding time during an active ride, including while your phone is locked.{preferences.shareSpeed && " This includes your current speed."} You can change either setting below.</p>}
        <button type="submit" className="ss-ride-primary ss-elite-username-save" disabled={!ready || busy || !elite || !usernameDraft || usernameDraft === preferences.username} aria-live="polite">{savingUsername ? "Saving…" : usernameSaved ? "Saved" : firstSharingSave ? "Save and share" : "Save"}</button>
      </form>
    </SettingsCard>
    <SettingsCard title="On the map">
      <label className="ss-elite-toggle">
        <span><strong>Visible to other riders</strong><small>Share your precise location, name, icon, ride distance, and riding time on wider map views during active rides.</small></span>
        <input type="checkbox" role="switch" checked={preferences.visible} disabled={!ready || busy || (!elite && !preferences.visible)} onChange={event => event.target.checked && preferences.username ? setConfirmSharing(true) : void update({ visible: event.target.checked })} />
      </label>
      <label className="ss-elite-toggle">
        <span><strong>Share current speed</strong><small>When you’re visible on the map, other riders can see your MPH by tapping your icon.</small></span>
        <input type="checkbox" role="switch" checked={preferences.shareSpeed} disabled={!ready || busy || (!elite && !preferences.shareSpeed)} onChange={event => void update({ shareSpeed: event.target.checked })} />
      </label>
    </SettingsCard>
    {ready && !elite && <p className="ss-elite-caption" role="status">Elite sharing is not active on this device yet.</p>}
    {pickerOpen && <RideDialog title="Choose your icon" className="ss-elite-icon-dialog" onClose={closePicker}>
      <div className="ss-elite-icons" role="group" aria-label="Map icons">
        {availableIcons.map(item => <button key={item.id} type="button" aria-label={item.name} aria-pressed={preferences.icon === item.id} onClick={() => { void update({ icon: item.id }); closePicker(); }} className="ss-elite-icon-choice">
          <PixelRiderIcon icon={item.id} />
        </button>)}
      </div>
      <button type="button" className="ss-ride-primary ss-elite-picker-done" onClick={closePicker}>Done</button>
    </RideDialog>}
    {confirmSharing && <RideDialog title="Appear on other riders’ maps?" onClose={()=>setConfirmSharing(false)}>
      <p>Your precise location, username, icon, current ride distance and riding time will be visible to everyone using OOS while you record a ride, including while your screen is locked. You can turn sharing off here at any time.</p>
      <p>{preferences.shareSpeed ? "Your current speed will also be shared." : "Your speed stays hidden unless you enable speed sharing."}</p>
      <button className="ss-ride-primary" disabled={busy} onClick={()=>{setConfirmSharing(false);void update({visible:true});}}>Enable visibility</button>
      <button className="ss-ride-secondary" onClick={()=>setConfirmSharing(false)}>Keep hidden</button>
    </RideDialog>}
    {error && <p role="alert" className="ss-elite-save-error">{error}</p>}
    {!ready && error && <button className="ss-ride-secondary" onClick={()=>setAttempt(n=>n+1)}>Try again</button>}
  </>;
}
