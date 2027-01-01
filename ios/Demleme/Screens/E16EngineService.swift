import Foundation
import OpenAPIRuntime

/// One line of a tool answer, ready to show.
struct E16AnswerLine: Identifiable, Equatable, Sendable {
    /// Path of the value in the answer (`steps.0.volume_l`).
    let id: String
    let label: String
    let value: String
}

protocol E16EngineService: Sendable {
    func runEngine(_ request: E16Request) async throws -> [E16AnswerLine]
}

private struct E16FieldIssue: Decodable {
    let field: String
}

private struct E16Problem: Decodable {
    let errors: [E16FieldIssue]?
}

extension LiveIPadE16ToolsService: E16EngineService {
    func runEngine(_ request: E16Request) async throws -> [E16AnswerLine] {
        guard let workspaceID = try await workspace.workspaceID() else {
            throw IPadE16ToolsServiceError.noWorkspace
        }
        let response = APIResponseCapture()
        do {
            try await APIClient.capturing(response) {
                try await send(request, workspaceID: workspaceID)
            }
        } catch {
            let fields = Self.rejectedInputs(error, body: response.errorBody)
            guard fields.isEmpty else { throw IPadE16ToolsServiceError.invalidFields(fields) }
            throw error
        }
        guard let data = response.data,
              let object = try JSONSerialization.jsonObject(with: data) as? [String: Any]
        else {
            throw IPadE16ToolsServiceError.unreadableResponse
        }
        return E16Answer(tool: request.tool).lines(object)
    }

    /// The input keys of a `422` problem body (`/grains/1/amount_kg` gives `grains.1.amount_kg`).
    private static func rejectedInputs(_ error: any Error, body: Data?) -> [String] {
        guard APIError.unwrap(error)?.status == 422,
              let body,
              let problem = try? JSONDecoder().decode(E16Problem.self, from: body)
        else { return [] }
        return (problem.errors ?? [])
            .map { $0.field.split(separator: "/").joined(separator: ".") }
            .filter { !$0.isEmpty }
    }
}

// MARK: - Operations

private extension LiveIPadE16ToolsService {
    func send(_ request: E16Request, workspaceID: String) async throws {
        var payload = OpenAPIObjectContainer()
        let values: [String: (any Sendable)?] = request.body.mapValues { $0.raw }
        payload.value = values
        switch request.tool.group {
        case .mash:
            try await sendMash(request.tool, payload, workspaceID)
        case .priming, .fermentation, .dilution:
            try await sendCellar(request.tool, payload, workspaceID)
        case .yeast, .water, .malt:
            try await sendLab(request.tool, payload, workspaceID)
        case .mead, .labelCost:
            try await sendMead(request.tool, payload, workspaceID)
        case .sensors:
            try await sendSensor(request.tool, payload, workspaceID)
        }
    }

    func sendMash(
        _ tool: E16EngineTool,
        _ payload: OpenAPIObjectContainer,
        _ workspaceID: String
    ) async throws {
        switch tool {
        case .mashSchedule:
            _ = try await api.client.tool_mash_schedule(
                .init(path: .init(workspace_id: workspaceID), body: .json(payload))
            ).ok
        case .decoctionVolume:
            _ = try await api.client.tool_decoction_volume(
                .init(path: .init(workspace_id: workspaceID), body: .json(payload))
            ).ok
        case .spargePlan:
            _ = try await api.client.tool_sparge_plan(
                .init(path: .init(workspace_id: workspaceID), body: .json(payload))
            ).ok
        case .totalWater:
            _ = try await api.client.tool_total_water(
                .init(path: .init(workspace_id: workspaceID), body: .json(payload))
            ).ok
        default:
            throw IPadE16ToolsServiceError.unreadableResponse
        }
    }

    func sendCellar(
        _ tool: E16EngineTool,
        _ payload: OpenAPIObjectContainer,
        _ workspaceID: String
    ) async throws {
        switch tool {
        case .caskConditioning:
            _ = try await api.client.tool_cask_conditioning(
                .init(path: .init(workspace_id: workspaceID), body: .json(payload))
            ).ok
        case .fermentationSchedule:
            _ = try await api.client.tool_fermentation_schedule(
                .init(path: .init(workspace_id: workspaceID), body: .json(payload))
            ).ok
        case .spunding:
            _ = try await api.client.tool_spunding(
                .init(path: .init(workspace_id: workspaceID), body: .json(payload))
            ).ok
        default:
            try await sendBlend(tool, payload, workspaceID)
        }
    }

    func sendBlend(
        _ tool: E16EngineTool,
        _ payload: OpenAPIObjectContainer,
        _ workspaceID: String
    ) async throws {
        switch tool {
        case .noChillIbu:
            _ = try await api.client.tool_no_chill_ibu(
                .init(path: .init(workspace_id: workspaceID), body: .json(payload))
            ).ok
        case .blend:
            _ = try await api.client.tool_blend(
                .init(path: .init(workspace_id: workspaceID), body: .json(payload))
            ).ok
        case .blendToTarget:
            _ = try await api.client.tool_blend_to_target(
                .init(path: .init(workspace_id: workspaceID), body: .json(payload))
            ).ok
        default:
            throw IPadE16ToolsServiceError.unreadableResponse
        }
    }

    func sendLab(
        _ tool: E16EngineTool,
        _ payload: OpenAPIObjectContainer,
        _ workspaceID: String
    ) async throws {
        switch tool {
        case .yeastReuse:
            _ = try await api.client.tool_yeast_reuse(
                .init(path: .init(workspace_id: workspaceID), body: .json(payload))
            ).ok
        case .profileDescribe:
            _ = try await api.client.tool_profile_describe(
                .init(path: .init(workspace_id: workspaceID), body: .json(payload))
            ).ok
        case .profileTool:
            _ = try await api.client.tool_profile_tool(
                .init(path: .init(workspace_id: workspaceID), body: .json(payload))
            ).ok
        case .maltAnalysis:
            _ = try await api.client.tool_malt_analysis(
                .init(path: .init(workspace_id: workspaceID), body: .json(payload))
            ).ok
        case .diastaticCheck:
            _ = try await api.client.tool_diastatic_check(
                .init(path: .init(workspace_id: workspaceID), body: .json(payload))
            ).ok
        default:
            throw IPadE16ToolsServiceError.unreadableResponse
        }
    }

    func sendMead(
        _ tool: E16EngineTool,
        _ payload: OpenAPIObjectContainer,
        _ workspaceID: String
    ) async throws {
        switch tool {
        case .meadNutrients:
            _ = try await api.client.tool_mead_nutrients(
                .init(path: .init(workspace_id: workspaceID), body: .json(payload))
            ).ok
        case .wineStabilizers:
            _ = try await api.client.tool_wine_stabilizers(
                .init(path: .init(workspace_id: workspaceID), body: .json(payload))
            ).ok
        case .backsweeten:
            _ = try await api.client.tool_backsweeten(
                .init(path: .init(workspace_id: workspaceID), body: .json(payload))
            ).ok
        case .labelEnergy:
            _ = try await api.client.tool_label_energy(
                .init(path: .init(workspace_id: workspaceID), body: .json(payload))
            ).ok
        case .landedPrice:
            _ = try await api.client.tool_landed_price(
                .init(path: .init(workspace_id: workspaceID), body: .json(payload))
            ).ok
        default:
            throw IPadE16ToolsServiceError.unreadableResponse
        }
    }

    func sendSensor(
        _ tool: E16EngineTool,
        _ payload: OpenAPIObjectContainer,
        _ workspaceID: String
    ) async throws {
        switch tool {
        case .ispindelCalibrate:
            _ = try await api.client.tool_ispindel_calibrate(
                .init(path: .init(workspace_id: workspaceID), body: .json(payload))
            ).ok
        case .ispindelConvert:
            _ = try await api.client.tool_ispindel_convert(
                .init(path: .init(workspace_id: workspaceID), body: .json(payload))
            ).ok
        case .tiltCalibrate:
            _ = try await api.client.tool_tilt_calibrate(
                .init(path: .init(workspace_id: workspaceID), body: .json(payload))
            ).ok
        case .tiltConvert:
            _ = try await api.client.tool_tilt_convert(
                .init(path: .init(workspace_id: workspaceID), body: .json(payload))
            ).ok
        default:
            throw IPadE16ToolsServiceError.unreadableResponse
        }
    }
}
