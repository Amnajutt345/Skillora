import { useRef, useState } from 'react';
import { useAuth } from '../context/AuthContext.jsx';
import * as api from '../api/api.js';
import { useToast } from './toast.jsx';
import Avatar from './Avatar.jsx';

// Upload, change or remove the profile picture. Used on the developer and recruiter
// profile pages only. The buttons are type="button" so they never submit the page's form.
export default function PictureUpload({ name }) {
  const { picture, setPicture } = useAuth();
  const toast = useToast();
  const input = useRef(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const run = async (action, message) => {
    setError('');
    setBusy(true);
    try {
      setPicture(await action());
      toast.success(message);
    } catch (e) {
      setError(e.message);
    }
    setBusy(false);
  };

  const choose = (e) => {
    const file = e.target.files?.[0];
    e.target.value = ''; // lets the same file be picked again
    if (file) run(() => api.uploadPicture(file), 'Profile picture saved.');
  };

  return (
    <section className="card picture-card">
      <Avatar src={picture} name={name} size="xl" />
      <div className="stack picture-actions">
        <div>
          <h2>Profile picture</h2>
          <p className="muted small">JPG, JPEG or PNG, up to 5 MB. It is cropped to a square.</p>
        </div>
        <div className="row">
          <button type="button" className="btn" disabled={busy} onClick={() => input.current?.click()}>
            {busy ? 'Saving…' : picture ? 'Change picture' : 'Upload picture'}
          </button>
          {picture && (
            <button type="button" className="btn ghost" disabled={busy} onClick={() => run(api.removePicture, 'Profile picture removed.')}>
              Remove picture
            </button>
          )}
        </div>
        <input ref={input} type="file" accept="image/png,image/jpeg,.png,.jpg,.jpeg" hidden onChange={choose} aria-label="Choose a profile picture" />
        {error && <div className="alert err" role="alert">{error}</div>}
      </div>
    </section>
  );
}
