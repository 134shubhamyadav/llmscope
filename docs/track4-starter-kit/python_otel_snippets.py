"""
Drop-in OpenTelemetry + PII Redaction + Bounded Prometheus Metrics (with Exemplars)
for grafanamumbai/llm-observability-starter (Track 4 — Observability Hackathon 2026).

Install dependencies in starter repo if missing:
  uv add opentelemetry-sdk opentelemetry-exporter-otlp \
         opentelemetry-instrumentation-fastapi opentelemetry-instrumentation-httpx \
         prometheus-client
"""

import logging
import os
import re
from typing import Any, Dict

from opentelemetry import propagate, trace
from opentelemetry.exporter.otlp.proto.http.trace_exporter import OTLPSpanExporter
from opentelemetry.instrumentation.fastapi import FastAPIInstrumentor
from opentelemetry.instrumentation.httpx import HTTPXClientInstrumentor
from opentelemetry.sdk.resources import Resource
from opentelemetry.sdk.trace import ReadableSpan, Span, SpanProcessor, TracerProvider
from opentelemetry.sdk.trace.export import BatchSpanProcessor
from prometheus_client import CONTENT_TYPE_LATEST, Counter, Histogram, generate_latest
from prometheus_client.openmetrics.exposition import (
    CONTENT_TYPE_LATEST as OPENMETRICS_CONTENT_TYPE,
    generate_latest as generate_openmetrics,
)

# --- 1. PII Redaction (Email, Indian Phone, PAN ID, Bearer/API Keys) ---
EMAIL_RE = re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}")
PAN_RE = re.compile(r"\b[A-Z]{5}\d{4}[A-Z]\b")
PHONE_RE = re.compile(r"(?<![A-Za-z0-9])(?:\+91[\s-]?)?[6-9]\d{4}[\s-]?\d{5}(?![A-Za-z0-9])")
SECRET_RE = re.compile(r"(Bearer\s+[A-Za-z0-9\-._~+/]+=*|sk-[A-Za-z0-9_-]{16,}|gsk_[A-Za-z0-9_-]{16,})", re.I)


def redact_pii(text: str) -> str:
    if not text:
        return text
    text = EMAIL_RE.sub("[REDACTED_EMAIL]", text)
    text = PAN_RE.sub("[REDACTED_PAN]", text)
    text = PHONE_RE.sub("[REDACTED_PHONE]", text)
    text = SECRET_RE.sub("[REDACTED_SECRET]", text)
    return text


class PIIRedactingSpanProcessor(SpanProcessor):
    """Scrubs email, phone, PAN, and secrets from span attributes BEFORE export to Tempo."""

    def on_start(self, span: Span, parent_context: Any = None) -> None:
        return

    def on_end(self, span: ReadableSpan) -> None:
        attrs = getattr(span, "_attributes", None)
        if not attrs:
            return
        for key, value in list(attrs.items()):
            if isinstance(value, str):
                attrs[key] = redact_pii(value)

    def shutdown(self) -> None:
        return

    def force_flush(self, timeout_millis: int = 30000) -> bool:
        return True


class PIIRedactingTraceLogFilter(logging.Filter):
    """Redacts PII and injects trace_id/span_id into Loki-bound JSON logs."""

    def filter(self, record: logging.LogRecord) -> bool:
        if isinstance(record.msg, str):
            record.msg = redact_pii(record.msg)
        if record.args:
            record.args = tuple(redact_pii(a) if isinstance(a, str) else a for a in record.args)
        ctx = trace.get_current_span().get_span_context()
        record.trace_id = format(ctx.trace_id, "032x") if ctx.is_valid else ""
        record.span_id = format(ctx.span_id, "016x") if ctx.is_valid else ""
        return True


# --- 2. OpenTelemetry Setup (FastAPI + HTTPX W3C traceparent) ---
def setup_telemetry(app: Any, service_name: str = "customer-support-ai") -> trace.Tracer:
    endpoint = os.getenv("OTEL_EXPORTER_OTLP_ENDPOINT", "http://localhost:4318")
    resource = Resource.create({"service.name": service_name, "deployment.environment": "hackathon"})
    provider = TracerProvider(resource=resource)
    provider.add_span_processor(PIIRedactingSpanProcessor())
    provider.add_span_processor(BatchSpanProcessor(OTLPSpanExporter(endpoint=f"{endpoint}/v1/traces")))
    trace.set_tracer_provider(provider)

    FastAPIInstrumentor.instrument_app(app, excluded_urls="/health,/metrics")
    HTTPXClientInstrumentor().instrument()  # Propagates W3C traceparent automatically

    logging.getLogger().addFilter(PIIRedactingTraceLogFilter())
    return trace.get_tracer(service_name)


def inject_traceparent_headers(headers: Dict[str, str] | None = None) -> Dict[str, str]:
    """Use on outbound MCP tool calls when not using instrumented httpx client."""
    carrier = dict(headers or {})
    propagate.inject(carrier)
    return carrier


# --- 3. Bounded-Cardinality Prometheus Metrics + Exemplars ---
# NEVER add user_id, session_id, prompt, trace_id, or request_id as labels.
USD_TO_INR = float(os.getenv("USD_TO_INR_RATE", "84"))

LLM_REQUESTS_TOTAL = Counter(
    "llm_requests_total",
    "Total LLM inference requests",
    ["endpoint", "model", "prompt_version", "status"],
)
LLM_DURATION_SECONDS = Histogram(
    "llm_request_duration_seconds",
    "End-to-end LLM request duration (seconds)",
    ["endpoint", "model", "prompt_version"],
    buckets=(0.1, 0.25, 0.5, 0.75, 1.0, 1.5, 2.5, 4.0, 8.0),
)
LLM_TTFT_SECONDS = Histogram(
    "llm_ttft_seconds",
    "Time to first token (seconds)",
    ["model", "prompt_version"],
    buckets=(0.05, 0.1, 0.25, 0.5, 0.8, 1.2, 2.0, 4.0),
)
LLM_TOKENS_TOTAL = Counter(
    "llm_tokens_total",
    "Tokens consumed",
    ["model", "prompt_version", "type"],
)
LLM_COST_USD_TOTAL = Counter(
    "llm_estimated_cost_usd_total",
    "Estimated USD cost",
    ["model", "prompt_version"],
)
LLM_COST_INR_TOTAL = Counter(
    "llm_estimated_cost_inr_total",
    "Estimated INR cost",
    ["model", "prompt_version"],
)
LLM_SILENT_FAILURES_TOTAL = Counter(
    "llm_silent_failures_total",
    "HTTP 200 responses that failed semantic/JSON validation",
    ["endpoint", "model", "prompt_version", "reason"],
)
LLM_SCHEMA_VALID_TOTAL = Counter(
    "llm_prompt_schema_valid_total",
    "Schema validity counter for v1 vs v2 regression tracking",
    ["prompt_version", "status"],
)
RAG_SCORE = Histogram(
    "rag_retrieval_score",
    "RAG top-k similarity score",
    ["collection"],
    buckets=(0.1, 0.25, 0.4, 0.5, 0.65, 0.8, 0.9, 1.0),
)
RAG_EMPTY_TOTAL = Counter(
    "rag_empty_retrievals_total",
    "RAG queries returning zero usable documents",
    ["collection"],
)
MCP_CALLS_TOTAL = Counter(
    "mcp_tool_calls_total",
    "Outbound MCP tool calls",
    ["tool_name", "status"],
)
MCP_RETRIES_TOTAL = Counter(
    "mcp_tool_retries_total",
    "Outbound MCP tool call retries",
    ["tool_name", "reason"],
)


def current_exemplar() -> Dict[str, str]:
    """Attach active trace_id as a Prometheus OpenMetrics exemplar."""
    ctx = trace.get_current_span().get_span_context()
    if ctx.is_valid:
        return {"trace_id": format(ctx.trace_id, "032x")}
    return {}


def observe_llm_call(
    endpoint: str,
    model: str,
    prompt_version: str,
    latency_s: float,
    ttft_s: float,
    input_tokens: int,
    output_tokens: int,
    cost_usd: float,
    http_status: int,
    silent_failure_reason: str | None = None,
) -> None:
    ex = current_exemplar()
    status = "error" if http_status >= 400 else "success"
    LLM_REQUESTS_TOTAL.labels(endpoint, model, prompt_version, status).inc()
    LLM_DURATION_SECONDS.labels(endpoint, model, prompt_version).observe(latency_s, exemplar=ex or None)
    if ttft_s > 0:
        LLM_TTFT_SECONDS.labels(model, prompt_version).observe(ttft_s, exemplar=ex or None)
    LLM_TOKENS_TOTAL.labels(model, prompt_version, "input").inc(input_tokens)
    LLM_TOKENS_TOTAL.labels(model, prompt_version, "output").inc(output_tokens)
    LLM_COST_USD_TOTAL.labels(model, prompt_version).inc(cost_usd)
    LLM_COST_INR_TOTAL.labels(model, prompt_version).inc(cost_usd * USD_TO_INR)

    if http_status == 200:
        is_invalid = bool(silent_failure_reason)
        LLM_SCHEMA_VALID_TOTAL.labels(prompt_version, "invalid" if is_invalid else "valid").inc()
        if silent_failure_reason:
            LLM_SILENT_FAILURES_TOTAL.labels(endpoint, model, prompt_version, silent_failure_reason).inc()


def render_metrics_response(accept_header: str = "") -> tuple[bytes, str]:
    """Serve OpenMetrics when requested by Prometheus so Exemplars are scraped."""
    if "application/openmetrics-text" in accept_header:
        return generate_openmetrics(), OPENMETRICS_CONTENT_TYPE
    return generate_latest(), CONTENT_TYPE_LATEST
