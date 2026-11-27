package com.autoforge.ai

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val prefs = getSharedPreferences("autoforge", MODE_PRIVATE)
        setContent { AutoForgeApp(prefs.getString("gemini_key", "") ?: "", { key -> prefs.edit().putString("gemini_key", key).apply() }) }
    }
}

data class AgentTask(val title: String, var state: String = "Queued", var details: String = "")

@Composable
fun AutoForgeApp(initialKey: String, saveKey: (String) -> Unit) {
    var apiKey by remember { mutableStateOf(initialKey) }
    var taskInput by remember { mutableStateOf("") }
    var running by remember { mutableStateOf(false) }
    var currentStatus by remember { mutableStateOf("Ready. Add a Gemini API key to enable research and task execution.") }
    var output by remember { mutableStateOf("") }
    val tasks = remember { mutableStateListOf<AgentTask>() }
    val scope = rememberCoroutineScope()

    MaterialTheme {
        Scaffold { padding ->
            Column(Modifier.fillMaxSize().padding(padding).padding(16.dp)) {
                Text("AutoForge AI", style = MaterialTheme.typography.headlineLarge)
                Text("Autonomous task • Web research • Progress", style = MaterialTheme.typography.titleMedium)
                Spacer(Modifier.height(10.dp))
                Card(Modifier.fillMaxWidth()) {
                    Column(Modifier.padding(14.dp)) {
                        Text("Agent status", style = MaterialTheme.typography.titleMedium)
                        Text(currentStatus)
                    }
                }
                Spacer(Modifier.height(10.dp))
                OutlinedTextField(value = apiKey, onValueChange = { apiKey = it; saveKey(it) },
                    modifier = Modifier.fillMaxWidth(), label = { Text("Gemini API key") },
                    visualTransformation = PasswordVisualTransformation(), singleLine = true)
                Text("Key is saved on this device. Do not share it or commit it to GitHub.", style = MaterialTheme.typography.labelSmall)
                Spacer(Modifier.height(8.dp))
                OutlinedTextField(value = taskInput, onValueChange = { taskInput = it }, modifier = Modifier.fillMaxWidth(),
                    label = { Text("Give an autonomous task in plain language") }, minLines = 2)
                Button(enabled = !running && taskInput.isNotBlank() && apiKey.isNotBlank(), onClick = {
                    val title = taskInput.trim()
                    taskInput = ""
                    val item = AgentTask(title, "Planning → Research → Execution → Review")
                    tasks.add(0, item)
                    output = ""
                    running = true
                    currentStatus = "Task accepted. Planner → Research → Execution → Review."
                    scope.launch {
                        try {
                            val result = withContext(Dispatchers.IO) { runGeminiTask(apiKey, title) }
                            item.state = "Completed"
                            item.details = result
                            output = result
                            currentStatus = "Task completed. Review the result below."
                        } catch (e: Exception) {
                            item.state = "Failed"
                            item.details = e.message ?: "Unknown error"
                            currentStatus = "Task failed: " + (e.message ?: "Unknown error")
                        } finally { running = false }
                    }
                }, modifier = Modifier.fillMaxWidth()) { Text(if (running) "Agent running…" else "Run task") }
                Spacer(Modifier.height(8.dp))
                Text("Task progress", style = MaterialTheme.typography.titleLarge)
                LazyColumn(Modifier.weight(1f)) {
                    items(tasks) { task ->
                        Card(Modifier.fillMaxWidth().padding(vertical = 4.dp)) {
                            Column(Modifier.padding(12.dp)) {
                                Text(task.title, style = MaterialTheme.typography.titleSmall)
                                Text(task.state)
                                if (task.details.isNotBlank()) Text(task.details.take(500), style = MaterialTheme.typography.bodySmall)
                            }
                        }
                    }
                }
                if (output.isNotBlank()) {
                    Card(Modifier.fillMaxWidth()) {
                        Column(Modifier.padding(12.dp)) {
                            Text("Latest agent report", style = MaterialTheme.typography.titleMedium)
                            Text(output.take(6000))
                        }
                    }
                }
                Text("Gemini with Google Search grounding. External actions require integrations and permissions.", style = MaterialTheme.typography.labelSmall)
            }
        }
    }
}

private fun runGeminiTask(key: String, task: String): String {
    val url = URL("https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=" + java.net.URLEncoder.encode(key, "UTF-8"))
    val conn = (url.openConnection() as HttpURLConnection).apply {
        requestMethod = "POST"
        connectTimeout = 30000
        readTimeout = 60000
        doOutput = true
        setRequestProperty("Content-Type", "application/json")
    }
    val prompt = "You are AutoForge, an autonomous task agent. Use Google Search for current research when useful. Work through: interpret goal and milestones; research reliable sources/resources; execute what can be done within this response; verify and report. Separate completed work from recommendations and actions needing credentials, app permissions, or a human. Cite URLs from grounding where available. User task: " + task
    val body = JSONObject().put("contents", JSONArray().put(JSONObject().put("parts", JSONArray().put(JSONObject().put("text", prompt))))))
        .put("tools", JSONArray().put(JSONObject().put("google_search", JSONObject())))
        .put("generationConfig", JSONObject().put("temperature", 0.3).put("maxOutputTokens", 8192))
    conn.outputStream.use { it.write(body.toString().toByteArray(Charsets.UTF_8)) }
    val code = conn.responseCode
    val stream = if (code in 200..299) conn.inputStream else conn.errorStream
    val raw = stream.bufferedReader().use { it.readText() }
    conn.disconnect()
    if (code !in 200..299) throw IllegalStateException("Gemini HTTP " + code + ": " + raw)
    val json = JSONObject(raw)
    val candidates = json.optJSONArray("candidates") ?: throw IllegalStateException("No candidate returned")
    val parts = candidates.optJSONObject(0)?.optJSONObject("content")?.optJSONArray("parts") ?: JSONArray()
    val text = buildString { for (i in 0 until parts.length()) { val p = parts.optJSONObject(i); if (p?.has("text") == true) append(p.optString("text")).append("\n") } }
    if (text.isBlank()) throw IllegalStateException("Empty model response")
    return text.trim()
}
