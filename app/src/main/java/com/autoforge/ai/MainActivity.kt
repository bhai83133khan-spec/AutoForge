package com.autoforge.ai

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContent { AutoForgeApp() }
    }
}


@Composable
fun AutoForgeApp() {
    var input by remember { mutableStateOf("") }
    var status by remember { mutableStateOf("Ready — local demo mode. AI execution is not connected yet.") }
    val tasks = remember { mutableStateListOf<String>() }
    MaterialTheme {
        Scaffold { padding ->
            Column(Modifier.fillMaxSize().padding(padding).padding(16.dp)) {
                Text("AutoForge AI", style = MaterialTheme.typography.headlineLarge)
                Text("Task agent • Research • Build", style = MaterialTheme.typography.titleMedium)
                Spacer(Modifier.height(12.dp))
                Card(shape = RoundedCornerShape(18.dp), modifier = Modifier.fillMaxWidth()) {
                    Column(Modifier.padding(16.dp)) {
                        Text("Agent status", style = MaterialTheme.typography.titleLarge)
                        Text(status)
                    }
                }
                Spacer(Modifier.height(12.dp))
                OutlinedTextField(value = input, onValueChange = { input = it }, modifier = Modifier.fillMaxWidth(), label = { Text("Describe a task") }, minLines = 2)
                Button(onClick = {
                    val task = input.trim()
                    if (task.isNotEmpty()) {
                        tasks.add(0, task)
                        status = "Task saved locally. Autonomous research/execution is planned for a later integration stage."
                        input = ""
                    }
                }, modifier = Modifier.fillMaxWidth()) { Text("Create task") }
                Spacer(Modifier.height(10.dp))
                Text("Task queue (${tasks.size})", style = MaterialTheme.typography.titleLarge)
                LazyColumn(Modifier.weight(1f)) {
                    items(tasks) { task ->
                        Card(Modifier.fillMaxWidth().padding(vertical = 5.dp)) {
                            Text(task, Modifier.padding(14.dp))
                        }
                    }
                }
                Text("Phase 1 • Android UI + CI scaffold", style = MaterialTheme.typography.labelMedium)
            }
        }
    }
}
