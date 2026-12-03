import { NextRequest, NextResponse } from "next/server";

function resolveBackendUrl(): string | null {
  const raw = process.env.BACKEND_URL || process.env.NEXT_PUBLIC_API_URL;
  if (!raw) {
    return process.env.NODE_ENV === "production" ? null : "http://localhost:8000";
  }

  let url = raw.trim();
  if (!url.startsWith("http://") && !url.startsWith("https://")) {
    url = `https://${url}`;
  }
  url = url.replace(/\/$/, "");

  try {
    const parsed = new URL(url);
    if (!parsed.hostname.includes(".") && !parsed.hostname.includes("localhost")) {
      parsed.hostname = `${parsed.hostname}.onrender.com`;
      return parsed.origin;
    }
  } catch {
    // fallback to trimmed url
  }
  return url;
}

async function proxyRequest(
  req: NextRequest,
  context: { params: Promise<{ path: string[] }> }
): Promise<NextResponse> {
  const backendUrl = resolveBackendUrl();
  if (!backendUrl) {
    return NextResponse.json(
      { detail: "BACKEND_URL environment variable is not configured on the frontend service." },
      { status: 500 }
    );
  }

  const { path } = await context.params;
  const targetUrl = `${backendUrl}/api/${path.join("/")}${req.nextUrl.search}`;

  const headers = new Headers(req.headers);
  headers.delete("host");
  headers.delete("connection");
  headers.delete("content-length");

  const hasBody = req.method !== "GET" && req.method !== "HEAD";
  const body = hasBody ? await req.arrayBuffer() : undefined;

  let upstream: Response;
  try {
    upstream = await fetch(targetUrl, {
      method: req.method,
      headers,
      body,
      redirect: "manual",
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to reach backend service";
    return NextResponse.json(
      { detail: `Backend service unavailable: ${message}` },
      { status: 502 }
    );
  }

  const responseHeaders = new Headers(upstream.headers);
  responseHeaders.delete("content-encoding");
  responseHeaders.delete("content-length");
  responseHeaders.delete("transfer-encoding");

  if (upstream.status === 204 || upstream.status === 304) {
    return new NextResponse(null, {
      status: upstream.status,
      statusText: upstream.statusText,
      headers: responseHeaders,
    });
  }

  const responseBody = await upstream.arrayBuffer();
  return new NextResponse(responseBody, {
    status: upstream.status,
    statusText: upstream.statusText,
    headers: responseHeaders,
  });
}

export const GET = proxyRequest;
export const POST = proxyRequest;
export const PUT = proxyRequest;
export const PATCH = proxyRequest;
export const DELETE = proxyRequest;
export const OPTIONS = proxyRequest;
export const HEAD = proxyRequest;
