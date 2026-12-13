import { type FormEvent, useState } from "react";
import { type Profile, saveInterests, saveProfile, SessionError } from "./session";

const categories = [
  ["outdoors", "Outdoors"],
  ["cinematography", "Cinematography"],
  ["creative-process", "Creative process"],
  ["technology", "Technology"],
] as const;

type Props = { profile: Profile; onSaved: (profile: Profile) => void };

export function ProfilePreferences({ profile, onSaved }: Props) {
  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>, interests: boolean) {
    event.preventDefault();
    if (pending) return;
    const form = new FormData(event.currentTarget);
    setPending(true);
    setError("");
    setNotice("");
    try {
      const updated = interests
        ? await saveInterests(form.getAll("category").map(String))
        : await saveProfile(String(form.get("displayName")), String(form.get("bio")));
      onSaved(updated);
      setNotice(interests ? "Interests saved." : "Profile saved.");
    } catch (failure) {
      setError(failure instanceof SessionError ? failure.message : "Could not save your changes. Try again.");
    } finally {
      setPending(false);
    }
  }

  return (
    <section className="status-panel" aria-label="Profile preferences">
      <form className="identity-form" onSubmit={(event) => { void submit(event, false); }}>
        <h2>Edit profile</h2>
        <label>Display name
          <input name="displayName" required maxLength={80} defaultValue={profile.displayName} />
        </label>
        <label>Bio
          <textarea name="bio" maxLength={400} rows={3} defaultValue={profile.bio} />
        </label>
        <button disabled={pending}>Save profile</button>
      </form>
      <form className="identity-form" onSubmit={(event) => { void submit(event, true); }}>
        <fieldset>
          <legend>Interests</legend>
          {categories.map(([id, label]) => (
            <label className="interest-choice" key={id}>
              <input type="checkbox" name="category" value={id} defaultChecked={profile.categoryIds.includes(id)} />
              {label}
            </label>
          ))}
        </fieldset>
        <button disabled={pending}>Save interests</button>
      </form>
      {notice && <p role="status">{notice}</p>}
      {error && <p role="alert" className="form-error">{error}</p>}
    </section>
  );
}
