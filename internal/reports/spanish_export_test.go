package reports

import (
	"encoding/csv"
	"reflect"
	"strings"
	"testing"
	"time"
)

func TestSpanishCSVRows(t *testing.T) {
	midnight := time.Date(2026, 12, 2, 5, 0, 0, 0, time.UTC).UnixMilli()
	noon := midnight + 12*3600000
	tz := "America/Bogota"
	alerts := LabelAlerts([]map[string]any{{
		"fired_at": midnight, "resolved_at": noon, "alert_type": "ping_loss",
		"subject": "=cliente", "detail": "Ping loss to sede, principal is 20% (at or above 15% for 60 s)",
	}}, tz)
	got, err := csv.NewReader(strings.NewReader(SpanishCSV(alerts, ExportSpecs["alerts"].Columns))).ReadAll()
	want := [][]string{
		{"Activación", "Tipo", "Asunto", "Detalle", "Resolución", "Interrupción"},
		{"2026-12-02 12:00:00 a. m.", "Pérdida de ping", "'=cliente", "Pérdida de ping hacia sede, principal: 20 % (al menos 15 % durante 60 s)", "2026-12-02 12:00:00 p. m.", "12h 0m"},
	}
	if err != nil || !reflect.DeepEqual(got, want) {
		t.Fatalf("CSV = %q, %v; want %q", got, err, want)
	}

	conn := LabelConnectivity([]ConnRow{{TS: midnight, Connected: 1}, {TS: noon}}, tz)
	out := SpanishCSV(conn, ExportSpecs["connectivity"].Columns)
	if !strings.Contains(out, "p. m.,Sin conexión,En curso") || !strings.Contains(out, "a. m.,En línea,") {
		t.Fatalf("estados de conectividad: %q", out)
	}
	for kind, spec := range ExportSpecs {
		export := SpanishCSV(nil, spec.Columns)
		cells := strings.Split(strings.TrimSpace(export), ",")
		for _, heading := range cells {
			if heading == "" {
				t.Errorf("encabezado vacío en %s: %q", kind, export)
			}
		}
		if len(cells) != len(spec.Columns) {
			t.Errorf("número de columnas en %s: %q", kind, export)
		}
	}
	if got := SpanishStamp(noon, ""); got != "2026-12-02 5:00:00 p. m. UTC" {
		t.Errorf("zona UTC: %q", got)
	}
}
