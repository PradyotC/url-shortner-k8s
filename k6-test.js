/**
 * k6 load test for the URL shortener.
 *
 * Run with:
 *   k6 run --env BASE_URL=http://$(minikube ip):30080 k6-test.js
 *
 * While this runs, open a second terminal and watch:
 *   kubectl get hpa url-shortener-hpa -w
 *   kubectl get pods -w
 */
import http from "k6/http";
import { check, sleep } from "k6";

// Ramp from 0 → 100 users, hold, then ramp down
// This mimics a real traffic spike so you can watch HPA fire
export const options = {
  stages: [
    { duration: "30s", target: 20 },   // warm up
    { duration: "60s", target: 100 },  // spike — should trigger HPA
    { duration: "30s", target: 100 },  // hold at peak
    { duration: "30s", target: 0 },    // cool down — watch pods scale down
  ],
  thresholds: {
    http_req_failed: ["rate<0.01"],     // less than 1% errors
    http_req_duration: ["p95<500"],     // 95% of requests under 500ms
  },
};

const BASE_URL = __ENV.BASE_URL || "http://localhost:30080";

// A handful of URLs to shorten — keeps it realistic
const URLS = [
  "https://google.com",
  "https://github.com",
  "https://kubernetes.io",
  "https://docs.python.org",
  "https://redis.io",
];

export default function () {
  // 70% of requests: shorten a URL
  if (Math.random() < 0.7) {
    const url = URLS[Math.floor(Math.random() * URLS.length)];
    const res = http.post(
      `${BASE_URL}/shorten`,
      JSON.stringify({ url }),
      { headers: { "Content-Type": "application/json" } }
    );
    check(res, {
      "shorten: status 201": (r) => r.status === 201,
      "shorten: has short_code": (r) => JSON.parse(r.body).short_code !== undefined,
    });

  // 30% of requests: hit health endpoint (simulates monitoring traffic)
  } else {
    const res = http.get(`${BASE_URL}/health`);
    check(res, { "health: status 200": (r) => r.status === 200 });
  }

  sleep(0.1); // 100ms think time between requests
}
