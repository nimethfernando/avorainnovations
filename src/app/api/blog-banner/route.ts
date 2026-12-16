import { NextRequest, NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

function escapeXml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function wrapTitle(title: string, maxChars = 32, maxLines = 3): string[] {
  const words = title.trim().split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (candidate.length <= maxChars) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = word;
      if (lines.length >= maxLines - 1) break;
    }
  }

  if (current && lines.length < maxLines) {
    const consumedWords = lines.join(' ').split(/\s+/).filter(Boolean).length;
    const remainingWords = words.slice(consumedWords);
    let lastLine = remainingWords.join(' ');
    if (lastLine.length > maxChars + 3) {
      lastLine = lastLine.slice(0, maxChars).trimEnd() + '...';
    }
    lines.push(lastLine);
  }

  return lines.length > 0 ? lines : ['AVORA Engineering Insight'];
}

function getPalette(category: string) {
  const cat = category.toLowerCase();
  if (cat.includes('database') || cat.includes('cloud')) {
    return { accent: '#06B6D4', secondary: '#2563EB', glow: 'rgba(6, 182, 212, 0.35)' };
  }
  if (cat.includes('mobile') || cat.includes('iot')) {
    return { accent: '#10B981', secondary: '#0284C7', glow: 'rgba(16, 185, 129, 0.32)' };
  }
  if (cat.includes('engineering')) {
    return { accent: '#3B82F6', secondary: '#6366F1', glow: 'rgba(59, 130, 246, 0.35)' };
  }
  return { accent: '#2563EB', secondary: '#06B6D4', glow: 'rgba(37, 99, 235, 0.38)' };
}

export async function GET(req: NextRequest) {
  const { searchParams } = req.nextUrl;
  const rawTitle = searchParams.get('title') || 'Enterprise AI & Digital Engineering';
  const rawCategory = searchParams.get('category') || 'Artificial Intelligence';

  const lines = wrapTitle(rawTitle);
  const palette = getPalette(rawCategory);
  const categoryUpper = escapeXml(rawCategory.toUpperCase());

  const startY = lines.length === 1 ? 340 : lines.length === 2 ? 310 : 282;
  const lineHeight = 62;

  const titleSvg = lines
    .map(
      (line, idx) =>
        `<text x="96" y="${startY + idx * lineHeight}" font-family="Inter, system-ui, -apple-system, sans-serif" font-size="48" font-weight="800" fill="#F8FAFC" letter-spacing="-0.025em">${escapeXml(
          line
        )}</text>`
    )
    .join('\n  ');

  const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="675" viewBox="0 0 1200 675" fill="none">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1200" y2="675" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#050816"/>
      <stop offset="55%" stop-color="#0A1229"/>
      <stop offset="100%" stop-color="#071B2E"/>
    </linearGradient>
    <radialGradient id="orb1" cx="0" cy="0" r="1" gradientUnits="userSpaceOnUse" gradientTransform="translate(960 175) rotate(130) scale(460)">
      <stop offset="0%" stop-color="${palette.accent}" stop-opacity="0.42"/>
      <stop offset="100%" stop-color="${palette.accent}" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="orb2" cx="0" cy="0" r="1" gradientUnits="userSpaceOnUse" gradientTransform="translate(260 590) rotate(25) scale(420)">
      <stop offset="0%" stop-color="${palette.secondary}" stop-opacity="0.28"/>
      <stop offset="100%" stop-color="${palette.secondary}" stop-opacity="0"/>
    </radialGradient>
    <pattern id="grid" width="48" height="48" patternUnits="userSpaceOnUse">
      <path d="M 48 0 L 0 0 0 48" fill="none" stroke="rgba(148, 163, 184, 0.08)" stroke-width="1"/>
    </pattern>
  </defs>

  <rect width="1200" height="675" fill="url(#bg)"/>
  <rect width="1200" height="675" fill="url(#grid)"/>
  <rect width="1200" height="675" fill="url(#orb1)"/>
  <rect width="1200" height="675" fill="url(#orb2)"/>

  <!-- Geometric Editorial Architecture Graphic -->
  <g opacity="0.72" transform="translate(790, 90)">
    <rect x="40" y="40" width="290" height="290" rx="36" stroke="${palette.accent}" stroke-opacity="0.35" stroke-width="1.5" fill="rgba(15, 23, 42, 0.45)"/>
    <rect x="92" y="92" width="186" height="186" rx="28" stroke="${palette.secondary}" stroke-opacity="0.55" stroke-width="1.5" fill="rgba(15, 23, 42, 0.6)"/>
    <circle cx="185" cy="185" r="46" stroke="#38BDF8" stroke-opacity="0.8" stroke-width="2" fill="rgba(37, 99, 235, 0.22)"/>
    <circle cx="185" cy="185" r="10" fill="#38BDF8"/>
    <circle cx="40" cy="185" r="6" fill="${palette.accent}"/>
    <circle cx="330" cy="185" r="6" fill="${palette.secondary}"/>
    <circle cx="185" cy="40" r="6" fill="#38BDF8"/>
    <circle cx="185" cy="330" r="6" fill="#38BDF8"/>
    <path d="M46 185H139M231 185H324M185 46V139M185 231V324" stroke="rgba(148, 163, 184, 0.35)" stroke-width="1.5" stroke-dasharray="4 4"/>
  </g>

  <!-- Brand Mark Header -->
  <g transform="translate(96, 86)">
    <rect width="38" height="38" rx="10" fill="${palette.accent}"/>
    <path d="M19 9L28 29H23.2L19 19.2L14.8 29H10L19 9Z" fill="#FFFFFF"/>
    <text x="52" y="25" font-family="Inter, system-ui, sans-serif" font-size="16" font-weight="700" fill="#E2E8F0" letter-spacing="0.12em">AVORA INNOVATIONS</text>
  </g>

  <!-- Category Pill -->
  <g transform="translate(96, 174)">
    <rect width="${Math.max(170, categoryUpper.length * 10 + 44)}" height="36" rx="18" fill="rgba(15, 23, 42, 0.78)" stroke="${palette.accent}" stroke-opacity="0.55" stroke-width="1.2"/>
    <circle cx="20" cy="18" r="4.5" fill="${palette.accent}"/>
    <text x="34" y="23" font-family="Inter, system-ui, sans-serif" font-size="12.5" font-weight="700" fill="#93C5FD" letter-spacing="0.1em">${categoryUpper}</text>
  </g>

  <!-- Dynamic Article Headline -->
  ${titleSvg}

  <!-- Bottom Accent Bar -->
  <rect x="96" y="558" width="120" height="4" rx="2" fill="${palette.accent}"/>
  <text x="96" y="592" font-family="Inter, system-ui, sans-serif" font-size="16" font-weight="500" fill="#94A3B8">Enterprise AI, Cloud &amp; Digital Engineering Insights</text>
</svg>`;

  return new NextResponse(svg, {
    status: 200,
    headers: {
      'Content-Type': 'image/svg+xml; charset=utf-8',
      'Cache-Control': 'public, max-age=86400',
    },
  });
}
