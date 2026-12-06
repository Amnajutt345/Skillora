import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext.jsx';
import * as api from '../../api/api.js';
import { useToast } from '../../components/toast.jsx';
import { Chip, Field, PageHead, fmtDate } from '../../components/ui.jsx';
import SkillPicker from '../../components/SkillPicker.jsx';

const STEPS = ['Uploading', 'Processing document', 'Extracting skills', 'Extraction completed'];
const INFO_FIELDS = [
  ['title', 'Professional title'],
  ['contact', 'Contact information'],
  ['qualification', 'Qualification'],
  ['education', 'Education'],
  ['experience', 'Experience'],
  ['bio', 'Short bio'],
];

export default function CvUpload() {
  const { profile, refresh } = useAuth();
  const [info, setInfo] = useState({});
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const nav = useNavigate();
  const input = useRef(null);
  const [catalogue, setCatalogue] = useState([]);
  const [step, setStep] = useState(0); // 0 idle, 1-4 progress, -1 failed
  const [error, setError] = useState('');
  const [file, setFile] = useState(null);
  const [skills, setSkills] = useState([]);
  const [over, setOver] = useState(false);

  useEffect(() => {
    api.listSkills().then(setCatalogue);
  }, []);

  const reset = () => {
    setStep(0); setError(''); setFile(null); setSkills([]); setInfo({});
    if (input.current) input.current.value = '';
  };

  const handle = async (f) => {
    if (!f) return;
    reset();
    setFile(f);
    setStep(1);
    try {
      setStep(2);
      const result = await api.uploadCv(f);
      setStep(3);
      // Only fill profile fields that are still empty, so existing details are never overwritten.
      const fresh = {};
      INFO_FIELDS.forEach(([key]) => {
        if (result.info[key] && !String(profile[key] || '').trim()) fresh[key] = result.info[key];
      });
      setInfo(fresh);
      setSkills(result.skills);
      setStep(4);
    } catch (e) {
      setError(e.message);
      setStep(-1);
    }
  };

  const confirm = async () => {
    setBusy(true);
    setError('');
    try {
      await api.confirmCv(profile.id, { skills, info });
      refresh();
      toast.success('Profile and Skill Sheet updated from your CV.');
      nav('/developer/view');
    } catch (e) {
      setError(e.message);
    }
    setBusy(false);
  };

  return (
    <div>
      <PageHead title="Upload Your CV" subtitle="Skillora extracts text and skills from your CV. You review them before they join your Skill Sheet." />
      {profile.cv && <div className="alert info">Current CV: <b>{profile.cv.fileName}</b> · uploaded {fmtDate(profile.cv.uploadedAt)}. Uploading a new CV adds to your skills; it does not remove existing ones.</div>}

      <section
        className={`card drop ${over ? 'over' : ''}`}
        onDragOver={(e) => { e.preventDefault(); setOver(true); }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); handle(e.dataTransfer.files[0]); }}
      >
        <p>Drag and drop your CV here</p>
        <p className="muted">PDF only, up to 5 MB. Scanned PDFs are read with OCR, which can take a little longer.</p>
        <div>
          <label className="btn">
            Browse Files
            <input ref={input} type="file" accept=".pdf,application/pdf" hidden onChange={(e) => handle(e.target.files[0])} />
          </label>
        </div>
        {file && <p className="small">Selected file: <b>{file.name}</b></p>}
      </section>

      {step !== 0 && (
        <section className="card stack">
          <h2>Extraction status</h2>
          <div className="row">
            {STEPS.map((s, i) => (
              <Chip key={s} tone={step === -1 ? '' : step > i + 1 || step === 4 ? 'ok' : step === i + 1 ? '' : ''}>
                {step === -1 ? '○' : step >= i + 1 && (step > i + 1 || step === 4) ? '✓' : step === i + 1 ? '●' : '○'} {s}
              </Chip>
            ))}
          </div>
          {step === -1 && <div className="alert err" role="alert">Extraction failed. {error}</div>}
        </section>
      )}

      {step === 4 && (
        <section className="card stack">
          <h2>Extracted skills</h2>
          {skills.length === 0 && <p className="muted">No catalogue skills were found in this CV. You can add skills below.</p>}
          <SkillPicker value={skills} onChange={setSkills} catalogue={catalogue} />
          {Object.keys(info).length > 0 && (
            <>
              <h2>Profile details found in your CV</h2>
              <p className="muted">These fill only the profile fields that are currently empty. Edit or clear them as needed.</p>
              {INFO_FIELDS.filter(([key]) => key in info).map(([key, label]) => (
                <Field key={key} label={label}>
                  {['education', 'experience', 'bio'].includes(key)
                    ? <textarea className="in" rows="4" value={info[key]} onChange={(e) => setInfo({ ...info, [key]: e.target.value })} />
                    : <input className="in" value={info[key]} onChange={(e) => setInfo({ ...info, [key]: e.target.value })} />}
                </Field>
              ))}
            </>
          )}
          <p className="muted">Review the details before confirming. Nothing is added to your profile or Skill Sheet until you confirm.</p>
          {error && <div className="alert err" role="alert">{error}</div>}
          <div className="row">
            <button className="btn" onClick={confirm} disabled={busy || (skills.length === 0 && Object.keys(info).length === 0)}>{busy ? 'Saving…' : 'Confirm and Save'}</button>
            <button className="btn ghost" onClick={reset}>Re-upload CV</button>
          </div>
        </section>
      )}
    </div>
  );
}
