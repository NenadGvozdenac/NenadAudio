// Points the download buttons straight at the installer of the latest release and shows its
// version. Without this (offline, GitHub API limit) they open the release page instead.
const REPO = 'NenadGvozdenac/NenadUtility';

async function latestRelease() {
  const res = await fetch(`https://api.github.com/repos/${REPO}/releases/latest`, { headers: { Accept: 'application/vnd.github+json' } });
  if (!res.ok) throw new Error(`GitHub answered ${res.status}`);
  return res.json();
}

async function linkInstaller() {
  try {
    const release = await latestRelease();
    const exe = (release.assets || []).find((a) => /^NenadUtility-Setup-.*\.exe$/i.test(a.name));
    if (!exe) return;
    for (const a of document.querySelectorAll('[data-download]')) {
      a.href = exe.browser_download_url;
      if (a.textContent.trim() === 'NenadUtility-Setup.exe') a.textContent = exe.name;
    }
    const mb = Math.round(exe.size / 1048576);
    const date = new Date(release.published_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
    document.getElementById('release-meta').textContent = `Version ${release.tag_name.replace(/^v/, '')} · ${mb} MB · ${date} · Windows 10 / 11, 64-bit`;
  } catch {
    // keep the links to the release page
  }
}

// a border under the navigation once the page scrolls
const nav = document.getElementById('nav');
const onScroll = () => nav.classList.toggle('scrolled', window.scrollY > 8);
window.addEventListener('scroll', onScroll, { passive: true });
onScroll();

linkInstaller();
