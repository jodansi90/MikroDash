package reports

import (
	"strings"
	"time"
)

// SpanishClock is the civil time already expressed in the report's zone.
func SpanishClock(t time.Time, seconds bool) string {
	layout := "3:04"
	if seconds {
		layout += ":05"
	}
	period := " a. m."
	if t.Hour() >= 12 {
		period = " p. m."
	}
	return t.Format(layout) + period
}

// SpanishStamp formats metadata straight from an epoch timestamp.
func SpanishStamp(ms int64, tz string) string {
	if ms == 0 {
		return ""
	}
	t := time.UnixMilli(ms).In(loc(tz))
	stamp := t.Format("2006-01-02") + " " + SpanishClock(t, true)
	if tz == "" {
		stamp += " UTC"
	}
	return stamp
}

// The report builders already format table rows in the selected zone.
// Convert the civil clock without applying that timezone a second time.
func spanishFormattedStamp(s string) string {
	civil, utc := strings.CutSuffix(s, " UTC")
	t, err := time.Parse("2006-01-02 15:04:05", civil)
	if err != nil {
		return s
	}
	out := t.Format("2006-01-02") + " " + SpanishClock(t, true)
	if utc {
		out += " UTC"
	}
	return out
}

var csvHeadings = map[string]string{
	"ts": "Fecha y hora", "target": "Destino", "rtt_ms": "RTT (ms)", "loss_pct": "Pérdida (%)",
	"interface": "Interfaz", "rx_mbps": "RX (Mbps)", "tx_mbps": "TX (Mbps)",
	"rx_mb": "Descarga (MB)", "tx_mb": "Subida (MB)",
	"fired_at": "Activación", "alert_type": "Tipo", "subject": "Asunto", "detail": "Detalle",
	"resolved_at": "Resolución", "down_time": "Interrupción",
	"status": "Estado", "down_duration": "Duración de la interrupción",
}

// SpanishCSV uses captions for people while keeping the existing CSV escaping,
// data types and column order.
func SpanishCSV(rows []map[string]any, columns []string) string {
	headings := make([]string, len(columns))
	for i, column := range columns {
		headings[i] = csvHeadings[column]
	}
	return toCSV(rows, columns, headings, func(column string, row map[string]any) any {
		value, ok := row[column].(string)
		if !ok {
			return row[column]
		}
		switch column {
		case "ts", "fired_at", "resolved_at":
			return spanishFormattedStamp(value)
		case "alert_type":
			return SpanishAlertLabel(value)
		case "detail":
			kind, _ := row["alert_type"].(string)
			return spanishAlertDetail(kind, value)
		case "status", "down_duration":
			return spanishReportLabel(value)
		default:
			return value
		}
	})
}
