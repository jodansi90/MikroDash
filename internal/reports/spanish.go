package reports

import (
	"strings"
	"time"
)

// These labels are used for human-readable documents and email.
var spanishReportLabels = map[string]string{
	"Ping Stability Report":  "Informe de estabilidad de ping",
	"Traffic History Report": "Informe de historial de tráfico",
	"Bandwidth Usage Report": "Informe de uso de ancho de banda",
	"Alert Events Report":    "Informe de alertas",
	"Connectivity Report":    "Informe de conectividad",
	"Timestamp":              "Fecha y hora", "Target": "Destino", "Loss (%)": "Pérdida (%)",
	"Interface": "Interfaz", "Download (MB)": "Descarga (MB)", "Upload (MB)": "Subida (MB)",
	"Fired At": "Activación", "Type": "Tipo", "Subject": "Asunto", "Detail": "Detalle",
	"Resolved At": "Resolución", "Down Time": "Interrupción", "Status": "Estado",
	"Down Duration": "Duración de la interrupción",
	"Uptime":        "Disponibilidad", "Avg RTT": "RTT medio", "Max RTT": "RTT máximo",
	"Avg Loss": "Pérdida media", "Samples": "Muestras", "Buckets": "Intervalos",
	"Loss %": "Pérdida %", "Peak RX": "Pico RX", "Peak TX": "Pico TX", "Avg RX": "Promedio RX",
	"Avg TX": "Promedio TX", "95th RX": "Percentil 95 RX", "Peak Util": "Uso máximo",
	"Total Download": "Descarga total", "Total Upload": "Subida total",
	"Download MB": "Descarga (MB)", "Upload MB": "Subida (MB)",
	"Open": "Abiertas", "Resolved": "Resueltas", "Top Type": "Tipo más frecuente",
	"Total Events": "Total de eventos", "Offline Events": "Desconexiones",
	"Total Downtime": "Interrupción total", "Longest Outage": "Interrupción más larga",
	"MB/minute": "MB/min", "MB/hour": "MB/hora", "MB/day": "MB/día", "MB/week": "MB/semana", "MB/month": "MB/mes",
	"Offline": "Sin conexión", "Online": "En línea", "Ongoing": "En curso",
	"ping": "Ping", "traffic": "Tráfico", "bandwidth": "Ancho de banda",
	"alerts": "Alertas", "connectivity": "Conectividad",
}

func spanishReportLabel(label string) string {
	if es, ok := spanishReportLabels[label]; ok {
		return es
	}
	if strings.HasPrefix(label, "Busiest ") {
		unit := "minuto"
		if strings.Contains(label, "Hour") {
			unit = "hora"
		}
		if strings.HasSuffix(label, "↑") {
			return "Mayor subida por " + unit
		}
		return "Mayor descarga por " + unit
	}
	return label
}

var spanishAlertLabels = map[string]string{
	"interface_down": "Interfaz desconectada", "ping_loss": "Pérdida de ping",
	"high_cpu": "Uso alto de CPU", "vpn_disconnected": "VPN desconectada",
	"host_down": "Host de NetWatch inaccesible", "router_offline": "Router desconectado",
	"routeros_update": "Actualización de RouterOS disponible", "routeros_updated": "RouterOS al día",
	"bgp_peer_down": "Sesión BGP caída", "bgp_prefix_change": "Cambio de prefijos BGP",
	"bgp_session_flapping": "Sesión BGP inestable", "bgp_hold_timer_warning": "Aviso del temporizador BGP",
	"device_absent": "Dispositivo ausente", "domain_routing_down": "Enrutamiento por dominio interrumpido",
	"connectivity": "Conectividad del router",
}

// SpanishAlertLabel keeps the alert key intact for callers that store or filter it.
func SpanishAlertLabel(key string) string {
	if label, ok := spanishAlertLabels[strings.ToLower(key)]; ok {
		return label
	}
	if key == "" {
		return "Alerta"
	}
	return key
}

// SpanishPDF supplies localized headings and cell values to the PDF renderer.
// The raw metric data and API field names keep their existing format.
func SpanishPDF(build PDFBuild) PDFBuild {
	sourceColumns, sourceRows := build.Columns, build.Rows
	build.Title = spanishReportLabel(build.Title)
	build.Meta.Spanish = true
	build.Columns = make([]string, len(sourceColumns))
	for i, col := range sourceColumns {
		build.Columns[i] = spanishReportLabel(col)
	}
	build.Rows = make([]map[string]any, 0, len(sourceRows))
	for i, row := range sourceRows {
		values := make(map[string]any, len(sourceColumns))
		for j, col := range sourceColumns {
			value := row[col]
			if v, ok := value.(string); ok {
				switch {
				case build.Truncated && i == len(sourceRows)-1 && j == 0:
					value = "Se muestran " + groupDigits(MaxPDFRows) + " de " + groupDigits(build.RowCount) + " filas. Acorta el intervalo o agrupa los datos."
				case col == "Type":
					value = SpanishAlertLabel(v)
				case col == "Timestamp" || col == "Fired At" || col == "Resolved At":
					value = spanishFormattedStamp(v)
				case col == "Detail":
					kind, _ := row["Type"].(string)
					value = spanishAlertDetail(kind, v)
				case col == "Status" || col == "Down Duration":
					value = spanishReportLabel(v)
				}
			}
			values[build.Columns[j]] = value
		}
		build.Rows = append(build.Rows, values)
	}
	build.Meta.Stats = append([]Stat(nil), build.Meta.Stats...)
	for i, stat := range build.Meta.Stats {
		if stat.Label == "Top Type" && stat.Value != "—" {
			build.Meta.Stats[i].Value = SpanishAlertLabel(stat.Value)
		}
		build.Meta.Stats[i].Label = spanishReportLabel(stat.Label)
	}
	if build.Meta.ChartData != nil {
		chart := *build.Meta.ChartData
		chart.YLabel = spanishReportLabel(chart.YLabel)
		chart.Lines = append([]Line(nil), chart.Lines...)
		for i, line := range chart.Lines {
			chart.Lines[i].Label = spanishReportLabel(line.Label)
		}
		build.Meta.ChartData = &chart
	}
	return build
}

func spanishPeriodLabel(frequency string, p Period, tz string) string {
	if frequency == "monthly" {
		months := [...]string{"enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"}
		t := time.UnixMilli(p.From).In(loc(tz))
		return months[t.Month()-1] + " de " + t.Format("2006")
	}
	return strings.Replace(Label(frequency, p, tz), " to ", " a ", 1)
}

// SpanishReportReason translates application states while preserving diagnostic
// details returned by SMTP or other external services.
func SpanishReportReason(reason string) string {
	switch reason {
	case ReasonPreAuth:
		return "El informe se creó antes de habilitar la autenticación. Vuelve a crearlo."
	case ReasonLostAccess:
		return "Quien creó el informe ya no tiene acceso a los informes de este router."
	case "the router no longer exists":
		return "El router ya no existe."
	case "the schedule's channel cannot send mail":
		return "El canal del informe no puede enviar correo."
	case "no interface configured":
		return "No se ha configurado una interfaz."
	default:
		return reason
	}
}
