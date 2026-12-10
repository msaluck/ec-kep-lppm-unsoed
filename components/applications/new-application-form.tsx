'use client';

import { useRef, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { submitApplication } from '@/app/actions/submit-application';

type PanelType = 'SAINTEK' | 'SOSHUM';

type NewApplicationFormProps = {
  proposerName: string;
  email: string;
  phone: string;
  institution: string;
};

const MAX_FILE_SIZE_BYTES = 4.5 * 1024 * 1024; // 4.5 MB serverless upload threshold
const MAX_TOTAL_UPLOAD_BYTES = 4.5 * 1024 * 1024; // 4.5 MB total request payload threshold

type AllowedFormat = 'WORD' | 'PDF';

type PanelDocumentField = {
  fileInputName: string;
  urlInputName: string;
  label: string;
  format: AllowedFormat;
  required: boolean;
  multiple?: boolean;
};

const SAINTEK_DOCUMENT_FIELDS: PanelDocumentField[] = [
  {
    fileInputName: 'saintekForm',
    urlInputName: 'saintekFormUrl',
    label: 'Form Aplikasi Saintek (Word)',
    format: 'WORD',
    required: true,
  },
  {
    fileInputName: 'proposal',
    urlInputName: 'proposalUrl',
    label: 'Proposal Penelitian',
    format: 'PDF',
    required: true,
  },
  {
    fileInputName: 'leaderStatement',
    urlInputName: 'leaderStatementUrl',
    label: 'Formulir Pernyataan Ketua Peneliti / Kegiatan Ilmiah',
    format: 'PDF',
    required: true,
  },
  {
    fileInputName: 'conflictOfInterest',
    urlInputName: 'conflictOfInterestUrl',
    label: 'Formulir Pernyataan Ketua Peneliti terkait Konflik Kepentingan',
    format: 'PDF',
    required: true,
  },
  {
    fileInputName: 'informedConsent',
    urlInputName: 'informedConsentUrl',
    label: 'Lembar Informed Consent (opsional)',
    format: 'PDF',
    required: false,
  },
  {
    fileInputName: 'supportingDocuments',
    urlInputName: 'supportingDocumentUrl',
    label: 'Dokumen Pendukung (opsional)',
    format: 'PDF',
    required: false,
    multiple: true,
  },
];

const SOSHUM_DOCUMENT_FIELDS: PanelDocumentField[] = [
  {
    fileInputName: 'soshumForm',
    urlInputName: 'soshumFormUrl',
    label: 'Form Aplikasi Telaah Etik (Word)',
    format: 'WORD',
    required: true,
  },
  {
    fileInputName: 'proposal',
    urlInputName: 'proposalUrl',
    label: 'Proposal Penelitian',
    format: 'PDF',
    required: true,
  },
  {
    fileInputName: 'leaderStatement',
    urlInputName: 'leaderStatementUrl',
    label: 'Formulir Pernyataan Ketua Peneliti / Kegiatan Ilmiah',
    format: 'PDF',
    required: true,
  },
  {
    fileInputName: 'conflictOfInterest',
    urlInputName: 'conflictOfInterestUrl',
    label: 'Formulir Pernyataan Ketua Peneliti terkait Konflik Kepentingan',
    format: 'PDF',
    required: true,
  },
  {
    fileInputName: 'researchInstrument',
    urlInputName: 'researchInstrumentUrl',
    label: 'Instrumen Penelitian (opsional)',
    format: 'PDF',
    required: false,
  },
  {
    fileInputName: 'informedConsent',
    urlInputName: 'informedConsentUrl',
    label: 'Lembar Informed Consent (opsional)',
    format: 'PDF',
    required: false,
  },
  {
    fileInputName: 'supportingDocuments',
    urlInputName: 'supportingDocumentUrl',
    label: 'Dokumen Pendukung (opsional)',
    format: 'PDF',
    required: false,
    multiple: true,
  },
];

function isValidFormat(fileName: string, format: AllowedFormat): boolean {
  const lower = fileName.toLowerCase();
  if (format === 'WORD') {
    return lower.endsWith('.doc') || lower.endsWith('.docx');
  }
  return lower.endsWith('.pdf');
}

function formatRequirementHint(field: PanelDocumentField): string {
  const reqLabel = field.required ? 'Wajib' : 'Opsional';
  const extLabel = field.format === 'WORD' ? '.doc / .docx' : '.pdf';
  const extra = field.multiple ? ', dapat lebih dari satu' : '';
  return `${reqLabel} (${extLabel}${extra})`;
}

function autoPrefixUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
}

export function NewApplicationForm({ proposerName, email, phone, institution }: NewApplicationFormProps) {
  const router = useRouter();
  const formRef = useRef<HTMLFormElement>(null);
  const topAlertRef = useRef<HTMLDivElement>(null);
  const [panelType, setPanelType] = useState<PanelType>('SAINTEK');
  const [researchType, setResearchType] = useState<string>('Penelitian');
  const [customResearchType, setCustomResearchType] = useState<string>('');
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const activeFields = panelType === 'SAINTEK' ? SAINTEK_DOCUMENT_FIELDS : SOSHUM_DOCUMENT_FIELDS;

  function handleFileChange(event: React.ChangeEvent<HTMLInputElement>, expectedFormat: AllowedFormat) {
    const files = event.target.files;
    if (!files || files.length === 0) return;

    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      if (!isValidFormat(file.name, expectedFormat)) {
        setError(
          expectedFormat === 'WORD'
            ? `Berkas "${file.name}" harus berformat Word (.doc atau .docx).`
            : `Berkas "${file.name}" harus berformat PDF (.pdf).`,
        );
        event.target.value = '';
        topAlertRef.current?.scrollIntoView({ behavior: 'smooth' });
        return;
      }
      if (file.size > MAX_FILE_SIZE_BYTES) {
        setError(
          `Ukuran berkas "${file.name}" (${(file.size / (1024 * 1024)).toFixed(1)}MB) melebihi batas 4.5MB untuk unggah langsung. Harap kompres berkas Anda atau gunakan kolom tautan Google Drive / Cloud storage pada kolom di bawahnya.`,
        );
        event.target.value = '';
        topAlertRef.current?.scrollIntoView({ behavior: 'smooth' });
        return;
      }
    }
    setError(null);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!formRef.current) return;

    setError(null);
    setSuccessMessage(null);
    setIsSubmitting(true);

    try {
      const formData = new FormData(formRef.current);

      // Pre-normalize URL fields in FormData before sending to server action
      for (const field of activeFields) {
        const val = formData.get(field.urlInputName);
        if (typeof val === 'string' && val.trim().length > 0) {
          formData.set(field.urlInputName, autoPrefixUrl(val));
        }
      }

      // Set researchType value
      if (researchType === 'Kegiatan Lainnya' && customResearchType.trim()) {
        formData.set('researchType', `Kegiatan Lainnya (${customResearchType.trim()})`);
      } else {
        formData.set('researchType', researchType);
      }

      // Helper check for uploaded file
      const hasFile = (val: FormDataEntryValue | null) => val instanceof File && val.size > 0;

      // Validate file formats, individual size, and total upload payload
      let totalUploadBytes = 0;
      for (const field of activeFields) {
        const entries = formData.getAll(field.fileInputName);
        for (const entry of entries) {
          if (entry instanceof File && entry.size > 0) {
            if (!isValidFormat(entry.name, field.format)) {
              setError(
                field.format === 'WORD'
                  ? `Berkas "${entry.name}" pada ${field.label} harus berformat Word (.doc / .docx).`
                  : `Berkas "${entry.name}" pada ${field.label} harus berformat PDF (.pdf).`,
              );
              setIsSubmitting(false);
              topAlertRef.current?.scrollIntoView({ behavior: 'smooth' });
              return;
            }
            if (entry.size > MAX_FILE_SIZE_BYTES) {
              setError(
                `Ukuran berkas "${entry.name}" (${(entry.size / (1024 * 1024)).toFixed(1)}MB) melebihi batas 4.5MB. Silakan kompres berkas terlebih dahulu atau gunakan tautan Google Drive / Cloud.`,
              );
              setIsSubmitting(false);
              topAlertRef.current?.scrollIntoView({ behavior: 'smooth' });
              return;
            }
            totalUploadBytes += entry.size;
          }
        }
      }

      if (totalUploadBytes > MAX_TOTAL_UPLOAD_BYTES) {
        setError(
          `Total ukuran berkas yang diunggah (${(totalUploadBytes / (1024 * 1024)).toFixed(1)}MB) melebihi batas 4.5MB untuk unggah langsung ke server. Silakan kompres berkas Anda, atau cantumkan tautan Google Drive / Cloud storage untuk dokumen yang berukuran besar.`,
        );
        setIsSubmitting(false);
        topAlertRef.current?.scrollIntoView({ behavior: 'smooth' });
        return;
      }

      // Validate required documents (must have uploaded file OR valid URL)
      for (const field of activeFields) {
        if (!field.required) continue;
        const hasUploaded = formData.getAll(field.fileInputName).some((entry) => hasFile(entry));
        const hasUrl = Boolean(formData.get(field.urlInputName));
        if (!hasUploaded && !hasUrl) {
          setError(`${field.label} wajib diunggah berkasnya atau dicantumkan tautan Google Drive / Cloud.`);
          setIsSubmitting(false);
          topAlertRef.current?.scrollIntoView({ behavior: 'smooth' });
          return;
        }
      }

      const result = await submitApplication(formData);

      if (!result.success) {
        setError(result.error);
        setIsSubmitting(false);
        topAlertRef.current?.scrollIntoView({ behavior: 'smooth' });
        return;
      }

      // Show immediate positive feedback before redirecting
      setSuccessMessage('Pengajuan berhasil! Mengalihkan ke halaman detail aplikasi Anda...');
      router.push(`/applications/${result.applicationId}?submitted=1`);
    } catch (err) {
      console.error('Submission error:', err);
      let message = 'Terjadi kendala saat mengirim pengajuan. Silakan periksa koneksi internet Anda atau gunakan tautan Google Drive / Cloud.';
      if (err instanceof Error) {
        if (err.message.includes('Server Components render') || err.message.includes('digest')) {
          message =
            'Gagal memproses berkas pengajuan di server. Mohon pastikan ukuran berkas yang diunggah tidak melebihi 4.5MB, atau cantumkan tautan Google Drive / Cloud Storage pada kolom yang disediakan.';
        } else {
          message = `Gagal mengirim pengajuan: ${err.message}`;
        }
      }
      setError(message);
      setIsSubmitting(false);
      topAlertRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }

  return (
    <div className="card">
      <div ref={topAlertRef}>
        {error && <div className="alert error mb-4">{error}</div>}
        {successMessage && <div className="alert success mb-4">{successMessage}</div>}
      </div>

      <form ref={formRef} onSubmit={handleSubmit}>
        {/* Section 1: Data Diri Pengusul */}
        <div className="mb-8">
          <h2 className="text-base font-bold text-(--text) pb-2 border-b border-(--border)">
            Data Diri Pengusul (Personal Information)
          </h2>
          <p className="text-xs text-(--muted) mt-1.5 mb-4">
            Informasi identitas pengusul yang tercatat di sistem.
          </p>

          <div className="field">
            <label htmlFor="proposerName">
              Nama Pengusul / Ketua Peneliti / Kegiatan Ilmiah <span className="text-(--error)">*</span>
            </label>
            <input id="proposerName" name="proposerName" required defaultValue={proposerName} />
          </div>

          <div className="field">
            <label htmlFor="email">Alamat Email</label>
            <input id="email" value={email} disabled />
          </div>

          <div className="field">
            <label htmlFor="phone">No. HP (WhatsApp)</label>
            <input id="phone" value={phone} disabled placeholder={phone ? undefined : 'Belum diisi di Profil'} />
          </div>

          <div className="field">
            <label htmlFor="institution">
              Universitas / Institusi <span className="text-(--error)">*</span>
            </label>
            <input id="institution" name="institution" required defaultValue={institution} />
          </div>
        </div>

        {/* Section 2: Informasi Usulan */}
        <div className="mb-8 border-t border-(--border) pt-6">
          <h2 className="text-base font-bold text-(--text) pb-2 border-b border-(--border)">
            Informasi Usulan & Jenis Panel
          </h2>
          <p className="text-xs text-(--muted) mt-1.5 mb-4">
            Pilih jalur panel telaah dan tentukan rincian usulan penelitian/kegiatan.
          </p>

          <div className="field">
            <label htmlFor="panelType">
              Jenis Panel <span className="text-(--error)">*</span>
            </label>
            <select
              id="panelType"
              name="panelType"
              value={panelType}
              onChange={(e) => {
                setPanelType(e.target.value as PanelType);
                setError(null);
              }}
            >
              <option value="SAINTEK">Panel Sains dan Teknologi</option>
              <option value="SOSHUM">Panel Sosial dan Humaniora</option>
            </select>
          </div>

          <div className="field">
            <label htmlFor="researchType">
              Jenis Penelitian / Kegiatan <span className="text-(--error)">*</span>
            </label>
            <select
              id="researchType"
              name="researchType"
              value={researchType}
              onChange={(e) => setResearchType(e.target.value)}
              required
            >
              <option value="Penelitian">Penelitian (Research)</option>
              <option value="Pelatihan">Pelatihan (Training)</option>
              <option value="Kegiatan Lainnya">Kegiatan Lainnya (Other Activity)</option>
            </select>
            <span className="text-[0.7rem] text-(--muted) mt-1 block">
              Pilih kategori kegiatan yang akan diajukan telaah etik.
            </span>
          </div>

          {researchType === 'Kegiatan Lainnya' && (
            <div className="field">
              <label htmlFor="customResearchType">Keterangan Kegiatan Lainnya (opsional)</label>
              <input
                id="customResearchType"
                name="customResearchType"
                value={customResearchType}
                onChange={(e) => setCustomResearchType(e.target.value)}
                placeholder="Contoh: Pengabdian Masyarakat, Pengujian Laboratorium, dll."
              />
            </div>
          )}

          <div className="field">
            <label htmlFor="title">
              Judul {researchType === 'Pelatihan' ? 'Pelatihan' : researchType === 'Kegiatan Lainnya' ? 'Kegiatan' : 'Penelitian'} <span className="text-(--error)">*</span>
            </label>
            <input
              id="title"
              name="title"
              required
              placeholder={`Masukkan judul lengkap ${researchType === 'Pelatihan' ? 'pelatihan' : researchType === 'Kegiatan Lainnya' ? 'kegiatan' : 'usulan penelitian'}`}
            />
          </div>
        </div>

        {/* Section 3: Kelengkapan Panel */}
        <div className="border-t border-(--border) pt-6">
          <h2 className="text-base font-bold text-(--text) pb-2 border-b border-(--border)">
            Kelengkapan {panelType === 'SAINTEK' ? 'Panel Sains dan Teknologi' : 'Panel Sosial dan Humaniora'}
          </h2>
          <p className="text-xs text-(--muted) mt-1.5 mb-5">
            Lengkapi berkas persyaratan berikut sesuai format yang ditentukan. Anda dapat{' '}
            <strong>mengunggah berkas secara langsung</strong> (maks. 4.5 MB) atau mencantumkan tautan Google Drive /
            Cloud storage sebagai alternatif jika berkas berukuran besar.
          </p>

          {activeFields.map((field, index) => (
            <div
              key={`${panelType}-${field.fileInputName}`}
              className="field rounded-xl border border-(--border) bg-(--surface) p-4 mb-4"
            >
              <label
                htmlFor={field.fileInputName}
                className="text-sm font-semibold text-(--text) flex items-center justify-between gap-2"
              >
                <span>
                  {index + 1}. {field.label} {field.required && <span className="text-(--error)">*</span>}
                </span>
                <span className="text-[0.7rem] text-(--muted) font-normal shrink-0">
                  {formatRequirementHint(field)}
                </span>
              </label>
              <div className="mt-2 space-y-2">
                <input
                  id={field.fileInputName}
                  name={field.fileInputName}
                  type="file"
                  multiple={field.multiple}
                  accept={field.format === 'WORD' ? '.doc,.docx' : '.pdf'}
                  onChange={(e) => handleFileChange(e, field.format)}
                />
                <input
                  id={field.urlInputName}
                  name={field.urlInputName}
                  type="text"
                  placeholder={
                    field.required
                      ? 'Atau tautan Google Drive / Cloud (opsional jika berkas sudah diunggah)'
                      : 'Atau tautan Google Drive / Cloud (opsional)'
                  }
                  onBlur={(e) => {
                    if (e.target.value.trim()) e.target.value = autoPrefixUrl(e.target.value);
                  }}
                />
              </div>
            </div>
          ))}
        </div>

        {/* Bottom Error & Success Notification (Visible right above submit button) */}
        {error && <div className="alert error mt-4 mb-2">{error}</div>}
        {successMessage && <div className="alert success mt-4 mb-2">{successMessage}</div>}

        <div className="mt-6 flex flex-col sm:flex-row items-start sm:items-center gap-3">
          <button
            type="submit"
            className="btn w-full sm:w-auto"
            disabled={isSubmitting || Boolean(successMessage)}
          >
            {isSubmitting ? (
              <span className="flex items-center gap-2">
                <svg className="animate-spin h-4 w-4" viewBox="0 0 24 24" fill="none">
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v4a4 4 0 00-4 4H4z" />
                </svg>
                Sedang Mengunggah & Mengirim...
              </span>
            ) : successMessage ? (
              '✓ Berhasil Dikirim'
            ) : (
              'Ajukan Aplikasi'
            )}
          </button>

          <span className="text-xs text-(--muted)">
            Pastikan seluruh dokumen wajib telah lengkap sebelum menekan tombol pengajuan.
          </span>
        </div>
      </form>
    </div>
  );
}
