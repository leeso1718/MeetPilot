import type { ReactNode } from 'react';

export const metadata = {
  title: 'MeetPilot',
  description: 'MeetPilot',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="ko">
      <body>{children}</body>
    </html>
  );
}
