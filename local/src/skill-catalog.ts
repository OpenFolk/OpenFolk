// The skills OpenFolk offers (skill-offers.ts installs them): a list that ships with OpenFolk, so an entry and every
// new state of it is checked and released together with the program; there are no free addresses. Each names its
// repository, the commit someone read, and the SHA-256 of every file: anything else is refused.
//
// A new state of a skill: read every file at the commit, note commit and checksums here, check that the changes below
// still apply (skill-offers.test.ts), and raise `revision` when only our changes are new.

import type { SkillOffer } from '../../shared/protocol.ts';

export interface CatalogSkill {
    /** The skill's name and its folder's. */
    id: string;
    texts: SkillOffer['texts'];
    license: string;
    /** owner/name on GitHub. */
    repo: string;
    /** The skill's folder in the repository. */
    path: string;
    commit: string;
    /** Raised when our own changes to the files change; commit and revision together are the skill's version. */
    revision: number;
    /** Every file with the SHA-256 of its bytes in the repository. */
    files: Record<string, string>;
    /** Programs the user may add, for what the Python packages cannot do alone. */
    programs: ('tesseract' | 'poppler')[];
    /** Our changes to the files, `python` being the full path of the skills' Python. Changed files say so in themselves. */
    adapt(files: Map<string, string>, python: string): void;
}

/** Replaces a text that has to be there: a new state of the skill without it must not pass unnoticed. */
function swap(files: Map<string, string>, file: string, from: string | RegExp, to: string): void {
    const text = files.get(file) ?? '';
    const next = text.replace(from, () => to);
    if (next === text) throw new Error(`${file}: the text to change is not there`);
    files.set(file, next);
}

/** A program's path for a command line, in Git Bash as in PowerShell: forward slashes, quoted only where needed. */
export function commandPath(file: string): string {
    const p = process.platform === 'win32' ? file.replaceAll('\\', '/') : file;
    return /^[\w.:/~+-]+$/.test(p) ? p : `"${p}"`;
}

const PDF_COMMIT = '719bc4d770751e89b8937629f83a2f87bcdef070';

export const SKILLS: readonly CatalogSkill[] = [{
    id: 'pdf',
    texts: {
        en: { title: 'PDF', summary: 'Read PDFs and take text and tables out of them, merge, split and rotate them, fill in forms, create new ones.' },
        de: { title: 'PDF', summary: 'PDFs lesen, Text und Tabellen herausholen, zusammenfügen, teilen und drehen, Formulare ausfüllen, neue erstellen.' },
    },
    license: 'Apache-2.0',
    repo: 'anthropics/skills',
    path: 'skills/pdf',
    // under Apache 2.0 only since 2c5958ecac7cee2b583967a2c4981d0f4a75c579 (2026-11-06): never offer an older state
    commit: PDF_COMMIT,
    revision: 1,
    files: {
        'SKILL.md': 'd1c7caf5f35eb7d37877dd7fc33a095037be2b34fb5d2f7f4d43bde3165bb4ee',
        'FORMS.md': 'd5df5757e23634cd8a1a37e092af6c3b3b63afb3fd3ce86337fce9017cc3ee9f',
        'REFERENCE.md': '07af9a8f59e77e88fe9b238a403348244f38a4771c54911c412716d8f88f0ea9',
        'LICENSE.txt': '58d1e17ffe5109a7ae296caafcadfdbe6a7d176f0bc4ab01e12a689b0499d8bd',
        'scripts/check_bounding_boxes.py': '0ced522402dd7b3c82a0be9518cf4e485fa9cc0467d7beab6ddb04cb36fcc3e1',
        'scripts/check_fillable_fields.py': '1fe10b9980a5493c9bbec8c20630c603eaa475b45403751c08f26738736647b8',
        'scripts/convert_pdf_to_images.py': '7f58e292a67e18a8ff000d30bad2469389546731f7e8a698cc1d0aed001ea15d',
        'scripts/create_validation_image.py': '8fa9fd7962c9f940045b81cf6b991e7c1057c1838e3f9cc6d305007a222ffebf',
        'scripts/extract_form_field_info.py': 'bb235b36f497bbb1c7c6821cecf527bbba7213520de11219da99f7b13a38c109',
        'scripts/extract_form_structure.py': '6814e3fe8f78c2b16d766c132b5a727ff7a31b71d76a7d46bd6e40fe50bc97c5',
        'scripts/fill_fillable_fields.py': 'd140872c2e92e41b1e05370ae8d270c5b7f5ebdf55d9905f03bc974a9c708ff5',
        'scripts/fill_pdf_form_with_annotations.py': '8a56e063a49ed53c0b0e1d312ecf8023af76816ed139486ec3b539873de202fd',
    },
    programs: ['tesseract', 'poppler'],
    adapt(files, python) {
        const py = commandPath(python);
        const quoted = py.startsWith('"');
        swap(files, 'SKILL.md', '# PDF Processing Guide\n', `<!-- Changed by OpenFolk: the section "Python for this skill" was added. Changed too: the Python commands in FORMS.md and
the rendering in scripts/convert_pdf_to_images.py. Everything else is as in https://github.com/anthropics/skills,
skills/pdf at commit ${PDF_COMMIT}, Apache License 2.0 (LICENSE.txt). -->

# PDF Processing Guide

## Python for this skill

Use this Python for everything in this skill, the scripts in \`scripts/\` and your own code, wherever \`python\` is written:

\`\`\`bash
${py} your_script.py
\`\`\`
${quoted ? '\nIn PowerShell put `&` in front of the quoted path.\n' : ''}
It has pypdf, pdfplumber, Pillow, pypdfium2, reportlab, cryptography, pdf2image and pytesseract. The \`python\` on the PATH
is the user's own and may have none of them: do not install packages into it. For a package missing here (pandas, for
example) do without it or ask the user.

Command-line tools (pdftotext, pdfimages, pdftoppm, qpdf, pdftk, tesseract, magick) may be missing on this machine; check before
relying on one, and prefer the Python way. Without Poppler, pdf2image does not work: render pages with pypdfium2 instead
(\`pypdfium2.PdfDocument(path)[0].render(scale=300 / 72).to_pil()\`). OCR needs the program Tesseract, on Windows often at
\`C:/Program Files/Tesseract-OCR/tesseract.exe\` and not on the PATH (\`pytesseract.pytesseract.tesseract_cmd\`); if it is
missing, tell the user instead of guessing the text.
`);
        swap(files, 'FORMS.md', /^/, `<!-- Changed by OpenFolk: the commands name the Python of this skill (see SKILL.md).${quoted ? ' In PowerShell put & in front of the quoted path.' : ''} -->\n`);
        swap(files, 'FORMS.md', /`python scripts\//g, `\`${py} scripts/`);
        swap(files, 'scripts/convert_pdf_to_images.py', 'from pdf2image import convert_from_path\n', `# Changed by OpenFolk: renders with pypdfium2; pdf2image needs the separate program Poppler.
import pypdfium2 as pdfium


def convert_from_path(pdf_path, dpi=200):
    with pdfium.PdfDocument(pdf_path) as pdf:
        pdf.init_forms()
        return [page.render(scale=dpi / 72).to_pil() for page in pdf]
`);
    },
}];
