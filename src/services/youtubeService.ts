// src/services/youtubeService.ts

const YOUTUBE_API_BASE = 'https://www.googleapis.com/youtube/v3';

export interface YouTubeSubscription {
  id: string;
  snippet: {
    title: string;
    description: string;
    resourceId: {
      channelId: string;
    };
    thumbnails: {
      default?: { url: string };
      medium?: { url: string };
      high?: { url: string };
    };
  };
}

export interface YouTubeVideo {
  id: string | { videoId?: string };
  snippet: {
    title: string;
    description: string;
    channelId: string;
    channelTitle: string;
    publishedAt: string;
    thumbnails: {
      default?: { url: string };
      medium?: { url: string };
      high?: { url: string };
    };
    resourceId?: {
      videoId?: string;
    };
  };
}

/**
 * Fetch the authenticated user's YouTube subscriptions.
 */
export const fetchSubscriptions = async (token: string): Promise<YouTubeSubscription[]> => {
  const response = await fetch(`${YOUTUBE_API_BASE}/subscriptions?part=snippet&mine=true&maxResults=50`, {
    headers: { Authorization: `Bearer ${token}` },
  });

  if (!response.ok) {
    const errorData = await response.json();
    throw new Error(errorData.error?.message || 'Failed to fetch YouTube subscriptions.');
  }

  const data = await response.json();
  return data.items || [];
};

/**
 * Fetch latest videos from a specific channel using its uploads playlist.
 */
export const fetchChannelUploads = async (token: string, channelId: string, maxResults = 4): Promise<YouTubeVideo[]> => {
  const uploadsPlaylistId = 'UU' + channelId.slice(2);
  const response = await fetch(
    `${YOUTUBE_API_BASE}/playlistItems?part=snippet&playlistId=${encodeURIComponent(uploadsPlaylistId)}&maxResults=${encodeURIComponent(String(maxResults))}`,
    {
      headers: { Authorization: `Bearer ${token}` },
    }
  );

  if (!response.ok) {
    // Some channels might not have public uploads playlists, log warning and return empty
    console.warn(`Failed to fetch uploads for channel ${channelId}`);
    return [];
  }

  const data = await response.json();
  return data.items || [];
};

let googleIdentityLoadPromise: Promise<boolean> | null = null;

/**
 * Dynamically load Google Identity Services client only when the YouTube tab is opened.
 */
export const loadGoogleIdentityScript = (): Promise<boolean> => {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return Promise.resolve(false);
  }
  if ((window as any).google?.accounts?.oauth2) {
    return Promise.resolve(true);
  }
  if (googleIdentityLoadPromise) {
    return googleIdentityLoadPromise;
  }

  googleIdentityLoadPromise = new Promise((resolve) => {
    const existing = document.querySelector<HTMLScriptElement>('script[src="https://accounts.google.com/gsi/client"]');
    if (existing) {
      if ((window as any).google?.accounts?.oauth2) {
        resolve(true);
        return;
      }
      existing.addEventListener('load', () => resolve(Boolean((window as any).google?.accounts?.oauth2)), { once: true });
      existing.addEventListener('error', () => {
        googleIdentityLoadPromise = null;
        resolve(false);
      }, { once: true });
      return;
    }

    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    script.onload = () => resolve(true);
    script.onerror = () => {
      googleIdentityLoadPromise = null;
      resolve(false);
    };
    document.head.appendChild(script);
  });

  return googleIdentityLoadPromise;
};
