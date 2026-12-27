using Jint;
using Jint.Native;
using Jint.Runtime;
using Jint.Runtime.Interop;
using OneOf;
using System.Dynamic;
using System.Reflection;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.Json.Serialization;
using YeetMacro2.Data.Models;
using YeetMacro2.ViewModels;
using YeetMacro2.ViewModels.NodeViewModels;

namespace YeetMacro2.Services;

public interface IScriptService
{
    string RunScript(ScriptNodeViewModel targetScript, MacroSetViewModel macroSet);
    void Stop();
}

public class ScriptService: IScriptService
{
    readonly LogServiceViewModel _logServiceViewModel;
    readonly IScreenService _screenService;
    readonly IToastService _toastService;
    readonly Engine _engine;
    readonly Random _random;
    readonly Dictionary<string, PatternNode> _jsonValueToPatternNode;
    readonly MacroService _macroService;

    readonly JsonSerializerOptions _jsonOpts = new ()
    {
        WriteIndented = true
    };

    public ScriptService(LogServiceViewModel LogServiceViewModel, IScreenService screenService, IToastService toastService, MacroService macroService)
    {
        _logServiceViewModel = LogServiceViewModel;
        _screenService = screenService;
        _toastService = toastService;
        _random = new Random();
        _jsonValueToPatternNode = [];
        _macroService = macroService;
        _engine = new Engine(options => options
            .SetTypeConverter(e => new JsToDotNetConverter(e))
            .AddObjectConverter(new DotNetToJsConverter())
            .AddExtensionMethods(typeof(System.Linq.Enumerable))
        );
        _engine.SetValue("sleep", new Action<int>((ms) => Sleep(ms)));
        _engine.SetValue("macroService", _macroService);
    }

    public void Sleep(int ms)
    {
        Thread.Sleep(ms);
    }

    public string RunScript(ScriptNodeViewModel targetScript, MacroSetViewModel macroSet)
    {
        string result = String.Empty;
        if (_macroService.IsRunning) return result;

        _engine.SetValue("result", JsValue.Null);

        var scriptLog = new ScriptLog() { 
            MacroSet = macroSet.Name, 
            Script = targetScript.Name, 
            Logs = new SortedObservableCollection<Log>((a, b) => (int)(b.Timestamp - a.Timestamp)),
            Timestamp = DateTime.Now.Ticks
        };
        dynamic logger = new ExpandoObject();
        logger.isPersistingLogs = false;
        logger.info = new Action<string>((msg) => {
            _logServiceViewModel.Info = msg;
            if (logger.isPersistingLogs)
            {
                scriptLog.Logs.Add(new Log()
                {
                    Message = msg,
                    Timestamp = DateTime.Now.Ticks
                });
            }
        });
        logger.debug = new Action<string>((msg) => {
            _logServiceViewModel.Debug = msg;
            if (logger.isPersistingLogs)
            {
                scriptLog.Logs.Add(new Log()
                {
                    Message = msg,
                    Timestamp = DateTime.Now.Ticks
                });
            }
        });
        logger.screenCapture = new Action<string>((msg) => {
            if (logger.isPersistingLogs)
            {
                var screenCaptureLog = _logServiceViewModel.GenerateScreenCaptureLog(msg);
                scriptLog.Logs.Add(screenCaptureLog);
            }
        });

        _engine.SetValue("logger", logger);

        // https://github.com/sebastienros/jint
        _macroService.IsRunning = true;
        try
        {
            foreach (var script in macroSet.Scripts.Root.Nodes)
            {
                if (script.Text is null) continue;

                if (script.Text.StartsWith("// @raw-script"))
                {
                    _engine.Execute(script.Text);
                }
                else
                {
                    _engine.Execute($"function {script.Name}() {{ {script.Text} }}");
                }
            }

            if (macroSet.UsePatternsSnapshot)
            {
                _engine.Execute($"patterns = {macroSet.Patterns.ToJson()};");
            }
            else
            {
                _engine.SetValue("patterns", macroSet.Patterns.Root);
            }

            _engine.SetValue("settings", macroSet.Settings.Root);
            _engine.SetValue("dailyManager", macroSet.Dailies);
            _engine.SetValue("weeklyManager", macroSet.Weeklies);

            var jsResult = _engine.Evaluate($"{{\n{targetScript.Text}\n {(targetScript.Text.StartsWith("// @raw-script") ? targetScript.Name + "()\n" : "")}}}");

            _toastService.Show(_macroService.IsRunning ? "Script finished..." : "Script stopped...");
            if (_macroService.IsRunning)
            {
                Vibration.Default.Vibrate(100);
            }

            if (jsResult is JsObject || jsResult is JsArray)
            {
                _engine.SetValue("result", jsResult);
                return _engine.Evaluate("JSON.stringify(result, null, 2)").AsString();
            }
            else if (jsResult is IObjectWrapper objectWrapper)
            {
                return JsonSerializer.Serialize(objectWrapper.Target, _jsonOpts);
            }
            else if (jsResult != JsValue.Null && jsResult != JsValue.Undefined)
            {
                return jsResult.ToString();
            }
            else
            {
                return String.Empty;
            }
        }
        catch (JavaScriptException jex)
        {
            _engine.SetValue("error", jex.Error);
            Vibration.Default.Vibrate(100);
            return _engine.Evaluate($"JSON.stringify({{ ...error, message: error.message, trace: `{jex.ToString().Replace('`', '^')}` }}, null, 2).replace(/\\\\n/g, \"\\n\")").AsString();
        }
        catch (Exception ex)
        {
            _toastService.Show("Error: " + ex.Message);
            _logServiceViewModel.LogException(ex);
            Vibration.Default.Vibrate(100);
            return $"{ex.Message}: \n\t{ex.StackTrace}";
        }
        finally
        {
            if (scriptLog.Logs.Count > 0)
            {
                _logServiceViewModel.Log(scriptLog);
            }

            _macroService.IsRunning = false;
            _macroService.Reset();
        }
    }

    public void Stop()
    {
        _macroService.IsRunning = false;
    }
}

// https://github.com/sebastienros/jint/blob/d48ebd50ba5af240f484a3763227d2a53999a365/Jint.Tests/Runtime/EngineTests.cs#L3079
public class JsToDotNetConverter(Engine engine) : DefaultTypeConverter(engine)
{
    readonly JsonSerializerOptions _jsonOpts = new()
    {
        Converters = { new JsonStringEnumConverter() },
        PropertyNameCaseInsensitive = true
    };

    public override object Convert(object value, Type type, IFormatProvider formatProvider)
    {
        if (type == typeof(Rect))
        {
            return JsonSerializer.Deserialize<Rect>(JsonSerializer.Serialize(value));
        }
        else if (type.IsEnum)
        {
            return Enum.Parse(type, value.ToString());
        }
        else if (type == typeof(DateTimeOffset))
        {
            return DateTimeOffset.Parse(value.ToString());
        }


        return base.Convert(value, type, formatProvider);
    }

    public override bool TryConvert(object value, Type type, IFormatProvider formatProvider, out object converted)
    {
        if (type == typeof(OneOf<PatternNode, PatternNode[]>))
        {
            converted = (OneOf<PatternNode, PatternNode[]>?)ToOneOfPatternNode(value);
            return true;
        }
        else if (type == typeof(PatternNode) && value is not PatternNode)
        {
            converted = PatternNodeManagerViewModel.FromJsonNode(JsonSerializer.Serialize(value));
            return true;
        }
        else if (type == typeof(PollPatternFindOptions))
        {
            var dict = value as IDictionary<string, object>;

            // Extract Callback before serialization to avoid serialization errors
            Func<JsValue, JsValue[], JsValue> callback = null;
            if (dict.ContainsKey("Callback"))
            {
                callback = dict["Callback"] as Func<JsValue, JsValue[], JsValue>;
            }

            // Create a filtered dictionary without Callback for serialization
            var filteredDict = new Dictionary<string, object>();
            foreach (var kvp in dict)
            {
                if (kvp.Key != "Callback" && kvp.Key != "PredicatePattern" && kvp.Key != "ClickPattern" &&
                    kvp.Key != "ClickPredicatePattern" && kvp.Key != "PrimaryClickPredicatePattern" &&
                    kvp.Key != "PrimaryClickInversePredicatePattern" && kvp.Key != "SwipePattern" &&
                    kvp.Key != "InversePredicatePattern" && kvp.Key != "NoOpPattern" && kvp.Key != "GoBackPattern")
                {
                    filteredDict[kvp.Key] = kvp.Value;
                }
            }

            var opts = JsonSerializer.Deserialize<PollPatternFindOptions>(JsonSerializer.Serialize(filteredDict), _jsonOpts);

            if (dict.ContainsKey("PredicatePattern"))
                opts.PredicatePattern = (OneOf<PatternNode, PatternNode[]>?)ToOneOfPatternNode(dict["PredicatePattern"]);

            if (dict.ContainsKey("ClickPattern"))
                opts.ClickPattern = (OneOf<PatternNode, PatternNode[]>?)ToOneOfPatternNode(dict["ClickPattern"]);

            if (dict.ContainsKey("ClickPredicatePattern"))
                opts.ClickPredicatePattern = (OneOf<PatternNode, PatternNode[]>?)ToOneOfPatternNode(dict["ClickPredicatePattern"]);

            if (dict.ContainsKey("PrimaryClickPredicatePattern"))
                opts.PrimaryClickPredicatePattern = (OneOf<PatternNode, PatternNode[]>?)ToOneOfPatternNode(dict["PrimaryClickPredicatePattern"]);

            if (dict.ContainsKey("PrimaryClickInversePredicatePattern"))
                opts.PrimaryClickInversePredicatePattern = (OneOf<PatternNode, PatternNode[]>?)ToOneOfPatternNode(dict["PrimaryClickInversePredicatePattern"]);

            if (dict.ContainsKey("SwipePattern"))
                opts.SwipePattern = ToOneOfPatternNode(dict["SwipePattern"]).AsT0;

            if (dict.ContainsKey("InversePredicatePattern"))
                opts.InversePredicatePattern = (OneOf<PatternNode, PatternNode[]>?)ToOneOfPatternNode(dict["InversePredicatePattern"]);

            if (dict.ContainsKey("NoOpPattern"))
                opts.NoOpPattern = (OneOf<PatternNode, PatternNode[]>?)ToOneOfPatternNode(dict["NoOpPattern"]);

            if (dict.ContainsKey("GoBackPattern"))
                opts.GoBackPattern = (OneOf<PatternNode, PatternNode[]>?)ToOneOfPatternNode(dict["GoBackPattern"]);

            // Set Callback directly without serialization
            opts.Callback = callback;

            converted = opts;
            return true;
        }
        else if (type == typeof(ClickPatternFindOptions))
        {
            var opts = JsonSerializer.Deserialize<ClickPatternFindOptions>(JsonSerializer.Serialize(value));
            converted = opts;
            return true;
        }
        else if (type == typeof(FindOptions))
        {
            var opts = JsonSerializer.Deserialize<FindOptions>(JsonSerializer.Serialize(value, _jsonOpts), _jsonOpts);
            converted = opts;
            return true;
        }
        else if (type == typeof(CloneOptions))
        {
            var dict = value as IDictionary<string, object>;
            var opts = JsonSerializer.Deserialize<CloneOptions>(JsonSerializer.Serialize(value, _jsonOpts), _jsonOpts);

            if (dict.ContainsKey("BoundsPattern"))
                opts.BoundsPattern = ToOneOfPatternNode(dict["BoundsPattern"]).AsT0;

            converted = opts;
            return true;
        }
        else if (type == typeof(Point))
        {
            converted = JsonSerializer.Deserialize<Point>(JsonSerializer.Serialize(value));
            return true;
        }
        else if (type == typeof(Rect))
        {
            converted = JsonSerializer.Deserialize<Rect>(JsonSerializer.Serialize(value));
            return true;
        }
        else if (type == typeof(JsonObject))
        {
            converted = JsonObject.Parse(JsonSerializer.Serialize(value));
            return true;
        }

        return base.TryConvert(value, type, formatProvider, out converted);
    }

    public OneOf<PatternNode, PatternNode[]> ToOneOfPatternNode(dynamic value)
    {
        if (value is object[] arr)
        {
            for (int i = 0; i < arr.Length; i++)
            {
                var obj = arr[i];
                if (obj is not PatternNode)
                {
                    arr[i] = PatternNodeManagerViewModel.FromJsonNode(JsonSerializer.Serialize(obj));
                }
            }

            return arr.Cast<PatternNode>().ToArray();
        }
        else if (value is PatternNode patternNode)
        {
            return value;
        }
        else
        {
            return PatternNodeManagerViewModel.FromJsonNode(JsonSerializer.Serialize(value));
        }
    }
}

// https://github.com/sebastienros/jint/discussions/1154
// https://www.appsloveworld.com/csharp/100/315/how-to-enumerate-a-dictionary-in-jint?expand_article=1
// Wrapping ObjectWrapper was considered when I thought I need to customize it
public class DotNetToJsConverter : Jint.Runtime.Interop.IObjectConverter
{
    public bool TryConvert(Engine engine, object value, out JsValue result)
    {
        // If you want object properties/methods to work in JavaScript for your type, add them here
        if (value is SettingNode || value is PatternNode || value is TodoJsonElementViewModel || value is DateTimeOffset)
        {
            result = ObjectWrapper.Create(engine, value);
            return true;
        }
        else if (value is JsonObject jsonObject)
        {
            result = engine.Evaluate($"return {jsonObject.ToJsonString()}");
            return true;
        }

        result = JsValue.Null;
        return false;
    }
}

