# VLMS Prometheus Alerts

This directory contains alerting rules for the metrics exposed by the API at `/metrics`.

Current rules cover:
- API 5xx error rate
- Processing queue backlog
- Processing failure spikes

Use these rules with a Prometheus server scraping the API service, or copy them into your alerting stack.
